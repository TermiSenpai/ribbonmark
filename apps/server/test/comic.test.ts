import { effortOf } from "@app/content";
import { sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { openDatabase } from "../src/db/database.ts";
import { picture, startServer, temporaryFolder, writeWork } from "./helpers.ts";

const pages = (...names: string[]) => names.map((name) => `![](media/${name}.png)`).join("\n\n");

/** A chapter of four pages, and another one of text. */
const comic = async () => ({
  "work.yaml": "title: Cometa\nkind: manga\nreadingProfile: paged\nreadingDirection: rtl\n",
  "media/a.png": await picture(20, 30, "#111111"),
  "media/b.png": await picture(20, 30, "#222222"),
  "media/c.png": await picture(20, 30, "#333333"),
  "media/d.png": await picture(20, 30, "#444444"),
  "01.md": `# Uno\n\n${pages("a", "b", "c", "d")}`,
  "02.md": "# Notas\n\nUnas palabras sobre la obra.",
});

async function linked() {
  const folder = await temporaryFolder();
  await writeWork(folder, await comic());
  const server = await startServer({ linkedFolders: [folder] });
  const [work] = await server.get("/works");
  return { ...server, folder, work };
}

const placeAt = (chapter: { id: string; document: { blocks: { id: string }[] } }, page: number) => ({
  locator: {
    chapterId: chapter.id,
    contentRevision: 1,
    target: { type: "block", blockId: chapter.document.blocks[page]!.id, charOffset: 0 },
    chapterProgress: page / 4,
  },
  readAt: "2026-05-01T10:00:00.000Z",
  finished: false,
});

test("a comic knows its pages and the way it is read", async () => {
  const { work, get } = await linked();
  expect(work).toMatchObject({ readingProfile: "paged", readingDirection: "rtl", pages: 4, words: 5 });
  const { chapters } = await get(`/works/${work.id}`);
  expect(chapters.map((c: { pages: number }) => c.pages)).toEqual([4, 0]);
  expect(await get(`/chapters/${chapters[0].id}`)).toMatchObject({ pages: 4 });
});

test("pages without a word count for the progress of the work", async () => {
  const { work, get, request } = await linked();
  const { chapters } = await get(`/works/${work.id}`);
  const chapter = await get(`/chapters/${chapters[0].id}`);
  await request("PUT", `/chapters/${chapter.id}/position`, placeAt(chapter, 2));
  const [after] = await get("/works");
  const whole = effortOf({ words: 5, pages: 4 });
  expect(after.reading.workProgress).toBeCloseTo(effortOf({ words: 0, pages: 4 }) / 2 / whole);
  expect((await get(`/chapters/${chapter.id}`)).position.locator.target.blockId).toBe(
    chapter.document.blocks[2].id,
  );
});

test("a chapter can be read in another way than its work, also in a copy", async () => {
  const { work, folder, get, request } = await linked();
  await writeWork(folder, {
    "02.md": "---\nreadingProfile: flow\n---\n\n# Notas\n\nUnas palabras sobre la obra.",
  });
  expect((await request("POST", "/library/refresh")).body).toEqual({ changed: true });
  const copy = (await request("POST", `/works/${work.id}/copy`, { title: "Copia" })).body;
  const copied = await get(`/works/${copy.id}`);
  expect(copied).toMatchObject({ readingDirection: "rtl", pages: 4, words: 5 });
  for (const { chapters } of [await get(`/works/${work.id}`), copied]) {
    const documents = await Promise.all(
      chapters.map(async ({ id }: { id: string }) => (await get(`/chapters/${id}`)).document),
    );
    expect(documents.map(({ readingProfile }) => readingProfile)).toEqual([undefined, "flow"]);
  }
});

test("chapters kept before there were pages are counted when the server starts", async () => {
  const { dataDir, folder, close } = await linked();
  await close();
  const { db, sqlite } = await openDatabase(dataDir);
  db.run(sql`update chapters set pages = 0, indexed_revision = 0`);
  sqlite.close();
  const server = await startServer({ dataDir, linkedFolders: [folder] });
  expect((await server.get("/works"))[0].pages).toBe(4);
});
