import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { sampleWork, startServer, temporaryFolder, writeWork } from "./helpers.ts";

async function started() {
  const folder = await temporaryFolder();
  await writeWork(folder, await sampleWork());
  const server = await startServer({ linkedFolders: [folder] });
  const [work] = await server.get("/works");
  const { chapters } = await server.get(`/works/${work.id}`);
  const session = (changes: object = {}) => ({
    chapterId: chapters[0].id,
    day: "2026-12-20",
    startedAt: "2026-12-20T08:00:00.000Z",
    updatedAt: "2026-12-20T08:10:00.000Z",
    seconds: 600,
    words: 2400,
    pages: 0,
    finished: false,
    ...changes,
  });
  const read = async (changes: object = {}, id: string = randomUUID()) => {
    const { status } = await server.request("PUT", `/me/activity/sessions/${id}`, session(changes));
    return { status, id };
  };
  const position = (chapter: number, readAt: string, finished: boolean, chapterProgress = 1) =>
    server.request("PUT", `/chapters/${chapters[chapter].id}/position`, {
      locator: {
        chapterId: chapters[chapter].id,
        contentRevision: 1,
        target: { type: "page", pageId: "", index: 0 },
        chapterProgress,
      },
      readAt,
      finished,
    });
  const detail = () => server.get(`/works/${work.id}`);
  const sessions = (query = "") => server.get(`/me/activity/sessions${query}`);
  const overview = () => server.get("/me/activity");
  return { ...server, work, chapters, session, read, position, detail, sessions, overview };
}

test("what was read is kept with its work and its chapter", async () => {
  const { read, sessions, chapters, work } = await started();
  const { id, status } = await read();
  expect(status).toBe(204);
  expect(await sessions()).toEqual([
    {
      id,
      workId: work.id,
      workTitle: "La sal",
      workAuthors: ["Inés"],
      workKind: "novel",
      workChapters: 2,
      coverAssetId: work.coverAssetId,
      chapterId: chapters[0].id,
      chapterNumber: "1",
      chapterTitle: "El faro",
      available: true,
      day: "2026-12-20",
      startedAt: "2026-12-20T08:00:00.000Z",
      updatedAt: "2026-12-20T08:10:00.000Z",
      seconds: 600,
      words: 2400,
      pages: 0,
      finished: false,
    },
  ]);
});

test("a session sent again grows, and never shrinks", async () => {
  const { read, sessions } = await started();
  const { id } = await read();
  await read({ seconds: 900, updatedAt: "2026-12-20T08:15:00.000Z", finished: true }, id);
  await read({ seconds: 700, updatedAt: "2026-12-20T08:12:00.000Z" }, id);
  const [only, ...others] = await sessions();
  expect(others).toEqual([]);
  expect(only).toMatchObject({ seconds: 900, finished: true, updatedAt: "2026-12-20T08:15:00.000Z" });
});

test("a session of a chapter that does not exist is refused", async () => {
  const { read } = await started();
  expect((await read({ chapterId: "nope" })).status).toBe(404);
  expect((await read({ seconds: 0 })).status).toBe(400);
  expect((await read({ day: "ayer" })).status).toBe(400);
});

test("sessions are asked for by days, the last one first", async () => {
  const { read, sessions } = await started();
  const at = (day: string) => ({
    day,
    startedAt: `${day}T08:00:00.000Z`,
    updatedAt: `${day}T08:10:00.000Z`,
  });
  for (const day of ["2026-12-18", "2026-12-20", "2026-12-19"]) await read(at(day));
  const days = async (query: string) => (await sessions(query)).map(({ day }: { day: string }) => day);
  expect(await days("")).toEqual(["2026-12-20", "2026-12-19", "2026-12-18"]);
  expect(await days("?from=2026-12-19")).toEqual(["2026-12-20", "2026-12-19"]);
  expect(await days("?from=2026-12-18&to=2026-12-19")).toEqual(["2026-12-19", "2026-12-18"]);
  expect(await days("?workId=nope")).toEqual([]);
});

test("the overview adds up every day", async () => {
  const { read, overview } = await started();
  await read();
  await read({ seconds: 300 });
  await read({ day: "2026-12-21", seconds: 60 });
  expect((await overview()).days).toEqual([
    { day: "2026-12-20", seconds: 900 },
    { day: "2026-12-21", seconds: 60 },
  ]);
});

test("the speed is only told after reading for a while", async () => {
  const { read, overview } = await started();
  await read({ seconds: 120, words: 500 });
  expect((await overview()).speed).toEqual({ wordsPerMinute: null, pagesPerMinute: null });
  await read({ seconds: 1080, words: 4300 });
  expect((await overview()).speed).toEqual({ wordsPerMinute: 240, pagesPerMinute: null });
  await read({ seconds: 900, words: 0, pages: 60 });
  expect((await overview()).speed).toEqual({ wordsPerMinute: 240, pagesPerMinute: 4 });
});

test("a chapter with a long video does not make anyone a slow reader", async () => {
  const { read, overview } = await started();
  await read({ seconds: 1200, words: 100 });
  expect((await overview()).speed.wordsPerMinute).toBeNull();
  await read({ seconds: 900, words: 3600 });
  expect((await overview()).speed.wordsPerMinute).toBe(240);
});

test("a work counts as finished with all its chapters read, and only if it was read here", async () => {
  const { read, overview, position, work } = await started();
  await position(0, "2026-12-20T09:00:00.000Z", true);
  await position(1, "2026-12-21T09:00:00.000Z", true);
  expect((await overview()).finished).toEqual([]);
  await read();
  expect((await overview()).finished).toEqual([{ workId: work.id, finishedAt: "2026-12-21T09:00:00.000Z" }]);
});

test("activity is deleted by days, by work or whole", async () => {
  const { read, sessions, request, work, detail, position } = await started();
  await position(0, "2026-12-20T09:00:00.000Z", true);
  await read();
  await read({ day: "2026-12-21" });
  await read({ day: "2026-12-22" });
  await request("DELETE", "/me/activity?from=2026-12-22");
  expect(await sessions()).toHaveLength(2);
  await request("DELETE", "/me/activity?workId=nope");
  expect(await sessions()).toHaveLength(2);
  await request("DELETE", `/me/activity?workId=${work.id}&from=2026-12-21&to=2026-12-21`);
  expect(await sessions()).toHaveLength(1);
  await request("DELETE", "/me/activity");
  expect(await sessions()).toEqual([]);
  expect((await detail()).chapters[0].finished).toBe(true);
});

test("without history nothing is kept", async () => {
  const { read, sessions, request } = await started();
  await request("PATCH", "/me/preferences", { keepsHistory: false });
  expect((await read()).status).toBe(204);
  expect(await sessions()).toEqual([]);
});

test("a work in the trash keeps its hours, and cannot be opened from them", async () => {
  const { request, get } = await startServer();
  const { body } = await request("POST", "/works", {
    title: "La rada",
    language: "es",
    kind: "novel",
    authors: [],
  });
  await request("PUT", `/me/activity/sessions/${randomUUID()}`, {
    chapterId: body.chapterId,
    day: "2026-12-20",
    startedAt: "2026-12-20T08:00:00.000Z",
    updatedAt: "2026-12-20T08:10:00.000Z",
    seconds: 600,
    words: 0,
    pages: 0,
    finished: false,
  });
  await request("DELETE", `/works/${body.id}`);
  expect(await get("/me/activity/sessions")).toMatchObject([{ workTitle: "La rada", available: false }]);
});

test("a work is rated and reviewed for oneself", async () => {
  const { detail, request, work, get } = await started();
  expect(await detail()).toMatchObject({ review: null, rating: null });
  await request("PUT", `/works/${work.id}/review`, { rating: 4, text: "  Se lee de un tirón.  " });
  expect(await detail()).toMatchObject({ rating: 4, review: { rating: 4, text: "Se lee de un tirón." } });
  expect((await get("/works"))[0].rating).toBe(4);
  await request("PUT", `/works/${work.id}/review`, { rating: null, text: "" });
  expect(await detail()).toMatchObject({ review: null, rating: null });
  expect((await request("PUT", `/works/${work.id}/review`, { rating: 6, text: "" })).status).toBe(400);
  expect((await request("PUT", "/works/nope/review", { rating: 3, text: "" })).status).toBe(404);
});

test("reading a work again keeps the earlier reading and starts from the beginning", async () => {
  const { read, position, request, detail, get, work, chapters, overview } = await started();
  await read();
  await position(0, "2026-12-20T09:00:00.000Z", true);
  await position(1, "2026-12-21T09:00:00.000Z", true);
  expect((await detail()).state).toBe("finished");

  const { status, body } = await request("POST", `/works/${work.id}/readings`);
  expect(status).toBe(200);
  const after = await detail();
  expect(after).toMatchObject({
    state: "pending",
    reading: null,
    next: { id: chapters[0].id },
    readings: [
      { id: body.id, startedAt: "2026-12-20T08:00:00.000Z", finishedAt: "2026-12-21T09:00:00.000Z" },
    ],
  });
  // What another device had saved before is not brought back.
  const { resetAt, position: place } = await get(`/chapters/${chapters[0].id}`);
  expect(place).toBeNull();
  expect(Date.parse(resetAt)).toBeGreaterThan(Date.now() - 60_000);
  expect((await position(0, "2026-12-22T09:00:00.000Z", true)).status).toBe(204);
  expect((await detail()).state).toBe("pending");
  expect((await overview()).finished).toEqual([{ workId: work.id, finishedAt: "2026-12-21T09:00:00.000Z" }]);
});

test("starting again can be undone", async () => {
  const { position, request, detail, get, work, chapters } = await started();
  await position(0, "2026-12-20T09:00:00.000Z", true);
  await position(1, "2026-12-21T09:00:00.000Z", false, 0.4);
  const { body } = await request("POST", `/works/${work.id}/readings`);
  expect((await detail()).readings).toMatchObject([{ finishedAt: null }]);
  expect((await request("POST", `/me/readings/${body.id}/restore`)).status).toBe(204);
  expect(await detail()).toMatchObject({ readings: [], reading: { chapterProgress: 0.4 } });
  expect((await get(`/chapters/${chapters[1].id}`)).resetAt).toBeNull();
  expect((await request("POST", `/me/readings/${body.id}/restore`)).status).toBe(404);
});

test("a work that was never opened has nothing to start again", async () => {
  const { request, work } = await started();
  expect((await request("POST", `/works/${work.id}/readings`)).status).toBe(404);
});

test("a chapter marked as not read does not come back from another device", async () => {
  const { position, request, get, work, chapters } = await started();
  await position(0, "2026-12-20T09:00:00.000Z", true);
  await request("PUT", `/works/${work.id}/chapters/read`, { chapterIds: [chapters[0].id], finished: false });
  const chapter = await get(`/chapters/${chapters[0].id}`);
  expect(chapter.position).toBeNull();
  expect(chapter.resetAt).not.toBeNull();
});
