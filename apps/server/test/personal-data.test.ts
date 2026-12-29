import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { PersonalData } from "@app/api-contract";
import { getTableColumns, is } from "drizzle-orm";
import { SQLiteTable } from "drizzle-orm/sqlite-core";
import { expect, test } from "vitest";
import * as schema from "../src/db/schema.ts";
import { sampleWork, startServer, temporaryFolder, writeWork } from "./helpers.ts";

async function installation() {
  const folder = await temporaryFolder();
  await writeWork(folder, await sampleWork());
  const server = await startServer({ linkedFolders: [folder] });
  const [work] = await server.get("/works");
  const { chapters } = await server.get(`/works/${work.id}`);
  const chapter = await server.get(`/chapters/${chapters[0].id}`);
  const locator = (index: number, chapterProgress: number) => ({
    chapterId: chapters[index].id,
    contentRevision: 1,
    target: { type: "page", pageId: "", index: 0 },
    chapterProgress,
  });
  const place = (index: number, readAt: string, finished: boolean, progress = 1) =>
    server.request("PUT", `/chapters/${chapters[index].id}/position`, {
      locator: locator(index, progress),
      readAt,
      finished,
    });
  const data = (): Promise<PersonalData> => server.get("/me/data");
  const bring = (from: object) => server.request("POST", "/me/data", from);
  return { ...server, folder, work, chapters, chapter, place, data, bring };
}

/** Something of everything that can be kept. */
async function used() {
  const home = await installation();
  const { request, work, chapters, chapter, place } = home;
  const block = chapter.document.blocks.find((item: { type: string }) => item.type === "paragraph");
  await place(0, "2026-12-18T10:00:00.000Z", true);
  await place(1, "2026-12-19T10:00:00.000Z", true);
  await request("POST", `/works/${work.id}/readings`);
  await place(0, new Date().toISOString(), false, 0.4);
  await request("PUT", `/me/activity/sessions/${randomUUID()}`, {
    chapterId: chapters[0].id,
    day: "2026-12-20",
    startedAt: "2026-12-20T08:00:00.000Z",
    updatedAt: "2026-12-20T08:10:00.000Z",
    seconds: 600,
    words: 2400,
    pages: 0,
    finished: false,
  });
  await request("PUT", `/works/${work.id}/review`, { rating: 4, text: "Un faro muy frío." });
  await request("PUT", `/works/${work.id}/state`, { state: "paused" });
  await request("PUT", `/annotations/${randomUUID()}`, {
    chapterId: chapters[0].id,
    kind: "highlight",
    color: "blue",
    note: "¿Quién vivía allí?",
    anchor: {
      contentRevision: 1,
      start: { blockId: block.id, offset: 3 },
      end: { blockId: block.id, offset: 16 },
      quote: "primera noche",
      before: "La ",
      after: " no durmió nadie en la casa del farero. A las 10",
      progress: 1 / 38,
    },
    createdAt: "2026-12-20T08:05:00.000Z",
    updatedAt: "2026-12-20T08:05:00.000Z",
  });
  const chosen = randomUUID();
  await request("PUT", `/lists/${chosen}`, { name: "Para esta noche", rules: null });
  await request("PUT", `/lists/${chosen}/works`, { workIds: [work.id] });
  await request("PUT", `/lists/${randomUUID()}`, { name: "Cortas", rules: { maxMinutes: 60 } });
  await request("PATCH", "/me/preferences", { dailyGoal: 20, lessMotion: true });
  await request("PATCH", "/me/reader-settings/all", { measure: 60 });
  await request("PATCH", `/me/reader-settings/work:${work.id}`, { theme: "sepia" });
  return home;
}

/** Without what is of each installation: its ids and the moment. */
function comparable(
  data: PersonalData,
  { work, chapters, chapter }: Awaited<ReturnType<typeof installation>>,
) {
  let text = JSON.stringify({ ...data, exportedAt: "" }).replaceAll(work.id, "WORK");
  chapters.forEach(({ id }: { id: string }, index: number) => {
    text = text.replaceAll(id, `CHAPTER ${index}`);
  });
  chapter.document.blocks.forEach(({ id }: { id: string }, index: number) => {
    text = text.replaceAll(id, `BLOCK ${index}`);
  });
  return JSON.parse(text);
}

test("what goes out of one installation is the same in another", async () => {
  const home = await used();
  const other = await installation();
  const data = await home.data();
  expect(data.works).toHaveLength(1);
  expect(data.works[0]!.chapters).toHaveLength(2);
  expect(other.work.id).not.toBe(home.work.id);

  const { status, body } = await other.bring(data);
  expect([status, body]).toEqual([200, { works: 1, missing: [] }]);
  expect(comparable(await other.data(), other)).toEqual(comparable(data, home));

  const [work] = await other.get("/works");
  expect(work).toMatchObject({ state: "paused", rating: 4, reading: { chapterProgress: 0.4 } });
  expect(await other.get("/annotations")).toMatchObject([{ note: "¿Quién vivía allí?", located: true }]);
});

test("bringing in the same file twice, or where it came from, changes nothing", async () => {
  const home = await used();
  const data = await home.data();
  await home.bring(data);
  await home.bring(data);
  expect({ ...(await home.data()), exportedAt: "" }).toEqual({ ...data, exportedAt: "" });
});

test("the most recent of both wins, and nothing of what is here is lost", async () => {
  const home = await installation();
  const other = await installation();
  await home.place(0, "2026-12-10T10:00:00.000Z", true, 1);
  await home.place(1, "2026-12-12T10:00:00.000Z", false, 0.7);
  await other.place(0, "2026-12-11T10:00:00.000Z", false, 0.2);
  await other.place(1, "2026-12-11T10:00:00.000Z", false, 0.3);
  await other.request("PATCH", "/me/preferences", { lessMotion: true, dailyGoal: 10 });
  await home.request("PATCH", "/me/preferences", { dailyGoal: 45 });
  await home.request("PUT", `/works/${home.work.id}/review`, { rating: 2, text: "" });
  await other.request("PUT", `/works/${other.work.id}/review`, { rating: 5, text: "" });

  await other.bring(await home.data());
  const { chapters, review } = await other.get(`/works/${other.work.id}`);
  expect(chapters).toMatchObject([
    { progress: 0.2, finished: true },
    { progress: 0.7, finished: false },
  ]);
  expect(review.rating).toBe(5);
  expect(await other.get("/me/preferences")).toMatchObject({ lessMotion: true, dailyGoal: 45 });
});

test("says which works are not here", async () => {
  const home = await used();
  const empty = await startServer();
  const { body } = await empty.request("POST", "/me/data", await home.data());
  expect(body).toEqual({ works: 0, missing: ["La sal"] });
  expect(await empty.get("/lists")).toHaveLength(2);
});

test("a note finds its place in a text that is not the same", async () => {
  const home = await used();
  const other = await installation();
  await writeFile(
    join(other.folder, "01-el-faro.md"),
    "# El faro\n\nUn prólogo que antes no estaba.\n\nLa primera noche no durmió nadie en la casa del farero.",
  );
  await other.request("POST", "/library/refresh");
  await other.bring(await home.data());
  const [note] = await other.get("/annotations");
  expect(note).toMatchObject({ located: true, anchor: { quote: "primera noche", contentRevision: 2 } });
  await rm(other.folder, { recursive: true, force: true });
});

test("does not take a file that is something else", async () => {
  const { bring, data } = await installation();
  expect(await bring({ hello: 1 })).toMatchObject({ status: 400, body: { error: "request.invalid" } });
  expect((await data()).works).toEqual([]);
});

test("everything that belongs to someone goes out, or is left out on purpose", () => {
  const goesOut = [
    ...["annotations", "lists", "pastReadings", "preferences", "readerSettings"],
    ...["readingPositions", "readingSessions", "reviews", "workStates"],
  ];
  /** Chapters that went back to not being read only matter to the devices of this server. */
  const staysHere = ["changes", "imports", "readingResets"];
  /** Who can come into this server, that means nothing in another one. */
  staysHere.push("invitations", "libraryAccess", "noticeDevices", "readingApps", "sessions");
  /** The works are not theirs, although they asked for their new chapters. */
  staysHere.push("followedWorks");
  const owned = Object.entries(schema).flatMap(([name, table]) =>
    is(table, SQLiteTable) && "userId" in getTableColumns(table) ? name : [],
  );
  expect(owned.sort()).toEqual([...goesOut, ...staysHere].sort());
});
