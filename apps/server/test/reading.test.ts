import { expect, test } from "vitest";
import { sampleWork, startServer, temporaryFolder, writeWork } from "./helpers.ts";

async function reading() {
  const folder = await temporaryFolder();
  await writeWork(folder, await sampleWork());
  const server = await startServer({ linkedFolders: [folder] });
  const [work] = await server.get("/works");
  const { chapters } = await server.get(`/works/${work.id}`);
  const chapter = await server.get(`/chapters/${chapters[0].id}`);
  const position = (charOffset: number, readAt: string, finished = false, chapterProgress = 0.5) => ({
    locator: {
      chapterId: chapter.id,
      contentRevision: 1,
      target: { type: "block", blockId: chapter.document.blocks[0].id, charOffset },
      chapterProgress,
    },
    readAt,
    finished,
  });
  const save = (input: object, id = chapter.id) => server.request("PUT", `/chapters/${id}/position`, input);
  const saved = async () => (await server.get(`/chapters/${chapter.id}`)).position;
  return { ...server, folder, work, chapters, chapter, position, save, saved };
}

test("the position is kept and shown in the library", async () => {
  const { save, saved, position, get, chapter } = await reading();
  expect((await save(position(12, "2026-01-01T10:00:00.000Z"))).status).toBe(204);
  expect(await saved()).toMatchObject({ finished: false, locator: { target: { charOffset: 12 } } });
  const [work] = await get("/works");
  expect(work.reading).toMatchObject({
    chapterId: chapter.id,
    chapterNumber: "1",
    chapterTitle: "El faro",
    chapterProgress: 0.5,
    chapterFinished: false,
  });
  expect(work.reading.workProgress).toBeGreaterThan(0);
  expect(work.reading.workProgress).toBeLessThan(0.5);
});

test("the most recent reading wins, whatever order they arrive in", async () => {
  const { save, saved, position } = await reading();
  await save(position(30, "2026-01-02T10:00:00.000Z"));
  await save(position(5, "2026-01-01T10:00:00.000Z"));
  expect((await saved()).locator.target.charOffset).toBe(30);
});

test("a device with its clock ahead does not block the others", async () => {
  const { save, saved, position } = await reading();
  await save(position(30, "2999-01-01T00:00:00.000Z"));
  await save(position(7, new Date(Date.now() + 1000).toISOString()));
  expect((await saved()).locator.target.charOffset).toBe(7);
});

test("a finished chapter stays finished when it is read again", async () => {
  const { save, saved, position, work, get } = await reading();
  await save(position(50, "2026-01-01T10:00:00.000Z", true, 1));
  await save(position(3, "2026-01-02T10:00:00.000Z", false, 0.1));
  expect(await saved()).toMatchObject({ finished: true, locator: { target: { charOffset: 3 } } });
  expect((await get(`/works/${work.id}`)).chapters[0]).toMatchObject({ finished: true, progress: 0.1 });
});

test("the position survives a restart", async () => {
  const { save, position, chapter, close, dataDir } = await reading();
  await save(position(21, "2026-01-01T10:00:00.000Z"));
  await close();
  const again = await startServer({ dataDir });
  expect((await again.get(`/chapters/${chapter.id}`)).position.locator.target.charOffset).toBe(21);
});

test("a position for another chapter is refused", async () => {
  const { save, position, chapters } = await reading();
  expect(await save(position(1, "2026-01-01T10:00:00.000Z"), chapters[1].id)).toEqual({
    status: 400,
    body: { error: "request.invalid" },
  });
  expect((await save(position(1, "2026-01-01T10:00:00.000Z"), "nope")).status).toBe(404);
});

test("reader settings are kept by scope", async () => {
  const { request, get, work } = await reading();
  await request("PATCH", "/me/reader-settings/all", { theme: "sepia", measure: 60 });
  await request("PATCH", `/me/reader-settings/work:${work.id}`, { theme: "black" });
  expect(await get("/me/reader-settings")).toEqual({
    all: { theme: "sepia", measure: 60 },
    [`work:${work.id}`]: { theme: "black" },
  });
  expect((await request("PATCH", "/me/reader-settings/all", { theme: "pink" })).status).toBe(400);
  expect((await request("PATCH", "/me/reader-settings/other", {})).status).toBe(400);
});
