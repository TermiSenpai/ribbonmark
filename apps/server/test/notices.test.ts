import type { Notice, NoticeAddress, Preferences } from "@app/api-contract";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { imports, libraryAccess, noticeDevices, readingSessions, sessions } from "../src/db/schema.ts";
import { Notifier } from "../src/notices.ts";
import { sampleWork, startServer, temporaryFolder, writeWork } from "./helpers.ts";

const address = (host = "fcm.googleapis.com", timeZone = "UTC"): NoticeAddress => ({
  endpoint: `https://${host}/send/abc`,
  keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) },
  timeZone,
});

/** Someone who reads a work, on a device that wants notices. `at` moves the clock of the server. */
async function reader(preferences: Preferences = {}, timeZone = "UTC") {
  const folder = await temporaryFolder();
  await writeWork(folder, await sampleWork());
  const server = await startServer({ linkedFolders: [folder] });
  const [work] = await server.get("/works");
  const { chapters } = await server.get(`/works/${work.id}`);
  const sent: Notice[] = [];
  let failure: { statusCode?: number } | null = null;
  const notifier = new Notifier({
    db: server.db,
    onError: () => {},
    send: async (_, notice) => {
      if (failure) throw Object.assign(new Error("push"), failure);
      sent.push(notice);
    },
  });
  await server.request("PATCH", "/me/preferences", preferences);
  const read = () =>
    server.request("PUT", `/works/${work.id}/chapters/read`, {
      chapterIds: [chapters[0].id],
      finished: true,
    });
  await read();
  expect((await server.request("PUT", "/me/notices", address(undefined, timeZone))).status).toBe(204);
  /** Tomorrow at that hour. */
  const at = (hour: number, days = 1) => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + days);
    date.setUTCHours(hour, 0, 0, 0);
    return date;
  };
  let last = 2;
  const publish = async () => {
    last += 1;
    await writeWork(folder, { [`0${last}-nuevo.md`]: `# Nuevo ${last}\n\nLlegó otra carta.` });
    await server.request("POST", "/library/refresh");
  };
  const check = async (now: Date) => {
    sent.length = 0;
    await notifier.check(now);
    return [...sent];
  };
  return {
    ...server,
    work,
    publish,
    check,
    at,
    failWith: (error: typeof failure) => {
      failure = error;
    },
  };
}

test("a new chapter of a work that is being read is told once", async () => {
  const { publish, check, at, work } = await reader();
  expect(await check(at(10))).toEqual([]);
  await publish();
  expect(await check(at(10))).toEqual([
    {
      type: "chapters",
      chapters: 1,
      works: 1,
      first: [{ workId: work.id, title: "La sal", chapterId: expect.any(String), number: "3" }],
    },
  ]);
  expect(await check(at(10))).toEqual([]);
  expect(await check(at(10, 2))).toEqual([]);
});

test("once a day, unless it is wanted at once", async () => {
  const daily = await reader();
  await daily.publish();
  expect(await daily.check(daily.at(10))).toHaveLength(1);
  // The clock of the test is ahead: what comes now is from after the last notice.
  daily.db.update(noticeDevices).set({ chaptersAt: new Date() }).run();
  await new Promise((resolve) => setTimeout(resolve, 5));
  await daily.publish();
  expect(await daily.check(daily.at(15))).toEqual([]);
  expect(await daily.check(daily.at(10, 2))).toHaveLength(1);

  const atOnce = await reader({ noticesDaily: false });
  await atOnce.publish();
  expect(await atOnce.check(atOnce.at(10))).toHaveLength(1);
  atOnce.db.update(noticeDevices).set({ chaptersAt: new Date() }).run();
  await new Promise((resolve) => setTimeout(resolve, 5));
  await atOnce.publish();
  expect(await atOnce.check(atOnce.at(10))).toHaveLength(1);
});

test("nothing arrives in the hours of rest, and it is told after them", async () => {
  const { publish, check, at } = await reader({ quietHours: { from: 23, to: 8 } });
  await publish();
  expect(await check(at(23))).toEqual([]);
  expect(await check(at(3, 2))).toEqual([]);
  expect(await check(at(9, 2))).toHaveLength(1);
});

test("the hours are the ones of the device", async () => {
  // Nine hours ahead of the server.
  const { publish, check, at } = await reader({ quietHours: { from: 23, to: 8 } }, "Asia/Tokyo");
  await publish();
  expect(await check(at(15))).toEqual([]);
  expect(await check(at(2))).toHaveLength(1);
});

test("works that are paused, or that nobody has started, say nothing", async () => {
  const { publish, check, at, request, work } = await reader();
  await request("PUT", `/works/${work.id}/state`, { state: "paused" });
  await publish();
  expect(await check(at(10))).toEqual([]);
});

test("what is not wanted, or was seen already, is not told", async () => {
  const off = await reader({ noticesChapters: false });
  await off.publish();
  expect(await off.check(off.at(10))).toEqual([]);
  const seen = await reader();
  await seen.publish();
  await seen.request("PATCH", "/me/preferences", { updatesSeenAt: new Date().toISOString() });
  expect(await seen.check(seen.at(10))).toEqual([]);
});

test("the works that somebody cannot see any more are not named", async () => {
  const { addPerson, db, work, publish, check, at, userId, get } = await reader();
  const guest = await addPerson("Leo");
  await guest.request("PUT", "/me/notices", address("updates.push.services.mozilla.com"));
  const { chapters } = await get(`/works/${work.id}`);
  const chapterIds = [chapters[0].id];
  await guest.request("PUT", `/works/${work.id}/chapters/read`, { chapterIds, finished: true });
  db.delete(noticeDevices).where(eq(noticeDevices.userId, userId!)).run();
  await publish();
  db.delete(libraryAccess).run();
  expect(await check(at(10))).toEqual([]);
});

test("the reminder comes at its hour, and not to whoever has read already", async () => {
  const { check, at, db, userId, work, get } = await reader({ reminderAt: 20 });
  expect(await check(at(19))).toEqual([]);
  expect(await check(at(20))).toEqual([
    { type: "reminder", reading: { title: "La sal", chapterId: expect.any(String), number: "2" } },
  ]);
  expect(await check(at(20))).toEqual([]);
  // The server was off at that hour: it is too late.
  expect(await check(at(22, 2))).toEqual([]);

  const { chapters } = await get(`/works/${work.id}`);
  const today = at(20, 3);
  const moment = new Date();
  const time = { day: today.toISOString().slice(0, 10), startedAt: moment, updatedAt: moment };
  const values = { id: "s1", userId: userId!, chapterId: chapters[1].id, ...time };
  db.insert(readingSessions)
    .values({ ...values, seconds: 300, words: 100, pages: 0, finished: false })
    .run();
  expect(await check(today)).toEqual([]);
});

test("an import that failed is told to whoever made it", async () => {
  const { check, at, db, userId } = await reader();
  const now = new Date(Date.now() + 1000);
  db.insert(imports)
    .values({ id: "i1", userId: userId!, state: "failed", works: [], createdAt: now, updatedAt: now })
    .run();
  expect(await check(at(10))).toEqual([{ type: "import", importId: "i1", name: "" }]);
  expect(await check(at(10))).toEqual([]);
});

test("a device that is gone is forgotten, and a service that fails is tried again later", async () => {
  const { publish, check, at, failWith, get } = await reader();
  await publish();
  failWith({ statusCode: 503 });
  expect(await check(at(10))).toEqual([]);
  failWith(null);
  expect(await check(new Date(at(10).getTime() + 60_000))).toEqual([]);
  expect(await check(at(11))).toHaveLength(1);

  expect((await get("/me/notices")).endpoint).not.toBeNull();
  await publish();
  failWith({ statusCode: 410 });
  await check(at(10, 3));
  expect((await get("/me/notices")).endpoint).toBeNull();
});

test("only the services of the browsers are written to", async () => {
  const { request } = await startServer();
  const hosts = ["localhost", "192.168.1.1", "example.com", "fcm.googleapis.com.example.com"];
  for (const host of hosts) expect((await request("PUT", "/me/notices", address(host))).status).toBe(400);
  const nowhere = await request("PUT", "/me/notices", address(undefined, "Nowhere/None"));
  expect(nowhere.status).toBe(400);
  expect((await request("PUT", "/me/notices", address("web.push.apple.com"))).status).toBe(204);
});

test("each device decides for itself, and leaving the account ends it", async () => {
  const { request, get, as, userId, db } = await startServer();
  const other = as(userId);
  await request("PUT", "/me/notices", address());
  const { publicKey, endpoint } = await get("/me/notices");
  expect(endpoint).toBe(address().endpoint);
  expect(publicKey).toMatch(/^[\w-]{87}$/);
  expect(await other.get("/me/notices")).toEqual({ publicKey, endpoint: null });
  await other.request("PUT", "/me/notices", address("web.push.apple.com"));
  await request("DELETE", "/me/notices");
  expect((await get("/me/notices")).endpoint).toBeNull();
  expect(db.select().from(noticeDevices).all()).toHaveLength(1);
  db.delete(sessions).run();
  expect(db.select().from(noticeDevices).all()).toEqual([]);
});
