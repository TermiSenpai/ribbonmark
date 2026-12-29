import { randomUUID } from "node:crypto";
import { createAnchor } from "@app/content";
import { expect, test } from "vitest";
import { openSession } from "../src/accounts/sessions.ts";
import { sampleWork, startServer, temporaryFolder, writeWork } from "./helpers.ts";

const day = (number: number) => `2026-01-0${number}T10:00:00.000Z`;

/** What two devices of the same person send, each change with its date, in whatever order it arrives. */
async function twoDevices() {
  const folder = await temporaryFolder();
  await writeWork(folder, await sampleWork());
  const server = await startServer({ linkedFolders: [folder] });
  const [{ id: workId }] = await server.get("/works");
  const work = () => server.get(`/works/${workId}`);
  const [first, second] = (await work()).chapters.map(({ id }: { id: string }) => id) as [string, string];
  const send = async (method: "PUT" | "PATCH" | "DELETE", url: string, at: string, payload?: object) =>
    (
      await server.inject({
        method,
        url: `/api${url}`,
        headers: { "x-changed-at": at },
        ...(payload && { payload }),
      })
    ).statusCode;
  const mark = (id: string, finished: boolean, at: string) =>
    send("PUT", `/works/${workId}/chapters/read`, at, { chapterIds: [id], finished });
  const read = (chapterId: string, readAt: string, finished = false, headers = {}) =>
    server.inject({
      method: "PUT",
      url: `/api/chapters/${chapterId}/position`,
      headers,
      payload: {
        locator: {
          chapterId,
          contentRevision: 1,
          target: { type: "page", pageId: "", index: 0 },
          chapterProgress: 0.5,
        },
        readAt,
        finished,
      },
    });
  return { ...server, workId, work, first, second, send, mark, read };
}

test("the state of a work is the last one chosen, also when it was to have none", async () => {
  const { send, work, workId } = await twoDevices();
  const choose = (state: string | null, at: string) => send("PUT", `/works/${workId}/state`, at, { state });
  expect(await choose(null, day(3))).toBe(204);
  expect(await choose("paused", day(2))).toBe(204);
  expect((await work()).state).toBe("pending");
  await choose("dropped", day(4));
  expect((await work()).state).toBe("dropped");
});

test("what was read after choosing a state counts, though the choice arrives later", async () => {
  const { send, work, workId, read, first } = await twoDevices();
  await read(first, day(3));
  await send("PUT", `/works/${workId}/state`, day(2), { state: "paused" });
  expect((await work()).state).toBe("reading");
});

test("a review is the last one written, and a deleted one does not come back", async () => {
  const { send, work, workId } = await twoDevices();
  const write = (text: string, at: string) =>
    send("PUT", `/works/${workId}/review`, at, { rating: null, text });
  await write("buena", day(1));
  await write("", day(3));
  await write("regular", day(2));
  expect((await work()).review).toBeNull();
});

test("chapters marked as read in two devices are joined", async () => {
  const { mark, work, first, second } = await twoDevices();
  await mark(second, true, day(2));
  await mark(first, true, day(1));
  expect((await work()).state).toBe("finished");
});

test("marking a chapter as not read wins only over what was before", async () => {
  const { mark, read, work, first, second } = await twoDevices();
  await mark(first, false, day(3));
  // Another device had it as read, and says it later.
  await mark(first, true, day(2));
  await read(first, day(2), true);
  expect((await work()).chapters[0]).toMatchObject({ finished: false, progress: 0 });

  await read(second, day(4), true);
  await mark(second, false, day(3));
  expect((await work()).chapters[1].finished).toBe(true);
});

test("a chapter opened again after being marked as not read keeps its place", async () => {
  const { mark, read, work, first } = await twoDevices();
  await mark(first, true, day(1));
  await read(first, day(3));
  await mark(first, false, day(2));
  expect((await work()).chapters[0]).toMatchObject({ finished: false, progress: 0.5 });
});

test("each preference is the last one chosen, without touching the others", async () => {
  const { send, get } = await twoDevices();
  await send("PATCH", "/me/preferences", day(3), { colorMode: "dark" });
  await send("PATCH", "/me/preferences", day(2), { colorMode: "light", coverSize: "large" });
  expect(await get("/me/preferences")).toEqual({ colorMode: "dark", coverSize: "large" });
});

test("each reader setting is the last one chosen, and can be taken away", async () => {
  const { send, get } = await twoDevices();
  const url = "/me/reader-settings/all";
  await send("PATCH", url, day(1), { theme: "sepia", font: "ui", measure: 60 });
  await send("PATCH", url, day(3), { theme: null, measure: 70 });
  await send("PATCH", url, day(2), { theme: "black", font: "read" });
  expect(await get("/me/reader-settings")).toEqual({ all: { font: "read", measure: 70 } });
  expect(await send("PATCH", url, day(4), { theme: "pink" })).toBe(400);
});

test("a date that has not come yet, or that is none, is now", async () => {
  const { send, get, request } = await twoDevices();
  await send("PATCH", "/me/preferences", "2999-01-01T00:00:00.000Z", { colorMode: "dark" });
  await send("PATCH", "/me/preferences", "yesterday", { colorMode: "light" });
  expect(await get("/me/preferences")).toEqual({ colorMode: "light" });
  await request("PATCH", "/me/preferences", { colorMode: "auto" });
  expect(await get("/me/preferences")).toEqual({ colorMode: "auto" });
});

async function withNotes() {
  const server = await twoDevices();
  const { document, revision } = await server.get(`/chapters/${server.first}`);
  const block = document.blocks[1];
  const anchor = createAnchor(
    document,
    revision,
    { blockId: block.id, offset: 0 },
    { blockId: block.id, offset: 10 },
  );
  const id = randomUUID();
  const write = (note: string, updatedAt: string, more: object = {}) =>
    server.request("PUT", `/annotations/${id}`, {
      ...{ chapterId: server.first, kind: "highlight", color: "yellow", anchor, note },
      ...{ createdAt: day(1), updatedAt, ...more },
    });
  const texts = async () =>
    (await server.get("/annotations")).map(({ note }: { note: string }) => note).sort();
  const remove = (at: string) => server.send("DELETE", `/annotations/${id}`, at);
  return { ...server, id, write, texts, remove };
}

test("a deleted note does not come back from an old device", async () => {
  const { write, texts, remove } = await withNotes();
  await write("una", day(1));
  await remove(day(3));
  expect((await write("vieja", day(2))).status).toBe(204);
  expect(await texts()).toEqual([]);
  await write("nueva", day(4));
  expect(await texts()).toEqual(["nueva"]);
});

test("a note changed after being deleted in another device stays", async () => {
  const { write, texts, remove } = await withNotes();
  await write("una", day(3));
  expect(await remove(day(2))).toBe(204);
  expect(await texts()).toEqual(["una"]);
});

test("when a note was changed in two devices, both are kept", async () => {
  const { write, texts } = await withNotes();
  await write("una", day(1));
  await write("desde el móvil", day(3), { knows: [day(1)] });
  await write("desde la tableta", day(2), { knows: [day(1)] });
  expect(await texts()).toEqual(["desde el móvil", "desde la tableta"]);
  // It did not know that it had arrived.
  await write("desde la tableta", day(2), { knows: [day(1)] });
  expect(await texts()).toHaveLength(2);
});

test("the note that loses is kept too when the last one arrives later", async () => {
  const { write, texts } = await withNotes();
  await write("una", day(1));
  await write("desde la tableta", day(2), { knows: [day(1)] });
  await write("desde el móvil", day(3), { knows: [day(1)] });
  expect(await texts()).toEqual(["desde el móvil", "desde la tableta"]);
});

test("a note changed over what there was, or only of color, is still one", async () => {
  const { write, texts } = await withNotes();
  await write("una", day(1));
  await write("dos", day(2), { knows: [day(1)] });
  await write("tres", day(3), { knows: [day(1), day(2)] });
  await write("tres", day(4), { color: "blue", knows: [day(1)] });
  expect(await texts()).toEqual(["tres"]);
});

test("a chapter says where another device got to, if it is further on", async () => {
  const { read, first, second, get, db, cookieName, userId } = await twoDevices();
  const phone = openSession(db, userId!, { device: { type: "phone", browser: "Safari" }, keep: true });
  await read(second, day(2), false, { cookie: `${cookieName}=${phone}` });
  await read(first, day(3));
  expect((await get(`/chapters/${first}`)).ahead).toEqual({
    chapterId: second,
    number: "2",
    readAt: day(2),
    device: "phone",
  });
  expect((await get(`/chapters/${second}`)).ahead).toBeNull();
});

test("a chapter only marked as read is not a place where somebody got to", async () => {
  const { mark, first, second, get } = await twoDevices();
  await mark(second, true, day(2));
  expect((await get(`/chapters/${first}`)).ahead).toBeNull();
});
