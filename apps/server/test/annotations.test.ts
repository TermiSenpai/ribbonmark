import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AnnotationInput } from "@app/api-contract";
import { blockText, type ContentDocument, createAnchor, textBlocks } from "@app/content";
import { expect, test } from "vitest";
import { sampleWork, startServer, temporaryFolder, writeWork } from "./helpers.ts";

const FIRST = "01-el-faro.md";
const QUOTE = "se apagó la luz";

async function library() {
  const folder = await temporaryFolder();
  await writeWork(folder, await sampleWork());
  const server = await startServer({ linkedFolders: [folder] });
  const [work] = await server.get("/works");
  const { chapters } = await server.get(`/works/${work.id}`);
  const chapterId: string = chapters[0].id;

  const anchorOn = async (quote: string) => {
    const chapter = await server.get(`/chapters/${chapterId}`);
    const document: ContentDocument = chapter.document;
    const block = textBlocks(document).find((candidate) => blockText(candidate).includes(quote))!;
    const offset = blockText(block).indexOf(quote);
    const point = (at: number) => ({ blockId: block.id, offset: at });
    return createAnchor(document, chapter.revision, point(offset), point(offset + quote.length))!;
  };
  const input = async (more: Partial<AnnotationInput> = {}): Promise<AnnotationInput> => ({
    chapterId,
    kind: "highlight",
    color: "yellow",
    note: "",
    anchor: await anchorOn(QUOTE),
    createdAt: "2026-01-01T10:00:00.000Z",
    updatedAt: "2026-01-01T10:00:00.000Z",
    ...more,
  });
  const put = (body: object, id: string = randomUUID()) => server.request("PUT", `/annotations/${id}`, body);
  const list = () => server.get("/annotations");
  const rewrite = async (change: (text: string) => string) => {
    const text = (await sampleWork())[FIRST];
    await writeFile(join(folder, FIRST), change(text));
    await server.request("POST", "/library/refresh");
  };
  return { ...server, folder, work, chapters, chapterId, input, put, list, rewrite };
}

test("a note is kept with the place it belongs to", async () => {
  const { put, input, list, work, chapterId, get } = await library();
  const id = randomUUID();
  expect((await put(await input({ note: "Aquí empieza todo." }), id)).status).toBe(204);
  expect(await list()).toEqual([
    {
      ...(await input({ note: "Aquí empieza todo." })),
      id,
      located: true,
      workId: work.id,
      workTitle: "La sal",
      chapterId,
      chapterNumber: "1",
      chapterTitle: "El faro",
      chapterAvailable: true,
    },
  ]);
  expect(await get(`/annotations?workId=${work.id}`)).toHaveLength(1);
  expect(await get("/annotations?workId=other")).toEqual([]);
});

test("the last change wins, whatever order they arrive in", async () => {
  const { put, input, list } = await library();
  const id = randomUUID();
  await put(await input({ note: "nueva", updatedAt: "2026-01-03T10:00:00.000Z" }), id);
  await put(await input({ note: "vieja", updatedAt: "2026-01-02T10:00:00.000Z" }), id);
  expect(await list()).toMatchObject([{ note: "nueva" }]);
});

test("it can be deleted, and deleting it twice is no problem", async () => {
  const { put, input, list, request } = await library();
  const id = randomUUID();
  await put(await input(), id);
  expect((await request("DELETE", `/annotations/${id}`)).status).toBe(204);
  expect((await request("DELETE", `/annotations/${id}`)).status).toBe(204);
  expect(await list()).toEqual([]);
});

test("a bookmark has no color and a highlight needs one", async () => {
  const { put, input } = await library();
  expect((await put(await input({ kind: "bookmark", color: null }))).status).toBe(204);
  expect((await put(await input({ color: null }))).status).toBe(400);
  expect((await put(await input({ kind: "bookmark" }))).status).toBe(400);
  expect((await put({ ...(await input()), color: "red" })).status).toBe(400);
  expect((await put(await input({ chapterId: "nope" }))).status).toBe(404);
  expect((await put(await input(), "not a uuid")).status).toBe(400);
});

test("a note follows its text when the author changes the chapter", async () => {
  const { put, input, list, rewrite, get, chapterId } = await library();
  await put(await input());
  await rewrite((text) =>
    text.replace("A las 10:30 ", "Llovía.\n\nEra tarde cuando ").replace("apagó", "fue"),
  );
  const [note] = await list();
  expect(note).toMatchObject({ located: true, anchor: { quote: "se fue la luz", contentRevision: 2 } });
  const { document } = await get(`/chapters/${chapterId}`);
  const block = textBlocks(document).find((candidate) => candidate.id === note.anchor.start.blockId)!;
  expect(blockText(block).slice(note.anchor.start.offset, note.anchor.end.offset)).toBe("se fue la luz");
});

test("a note whose text is gone says so, keeps the text, and is found if it returns", async () => {
  const { put, input, list, rewrite } = await library();
  await put(await input({ note: "Importante." }));
  await rewrite((text) => text.slice(0, text.indexOf("A las 10:30")));
  expect(await list()).toMatchObject([{ located: false, note: "Importante.", anchor: { quote: QUOTE } }]);
  await rewrite((text) => text);
  expect(await list()).toMatchObject([{ located: true, anchor: { quote: QUOTE } }]);
});

test("a note written on an old version of the text is placed on the new one", async () => {
  const { put, input, list, rewrite } = await library();
  const old = await input();
  await rewrite((text) => text.replace("A las 10:30 ", ""));
  await put(old);
  expect(await list()).toMatchObject([
    { located: true, anchor: { contentRevision: 2, start: { offset: 0 }, quote: QUOTE } },
  ]);
});

test("the notes of a chapter whose file is gone are still there", async () => {
  const { put, input, list, folder, request } = await library();
  await put(await input({ note: "No la pierdas." }));
  await rm(join(folder, FIRST));
  await request("POST", "/library/refresh");
  expect(await list()).toMatchObject([{ note: "No la pierdas.", chapterAvailable: false }]);
});

test("notes come in reading order", async () => {
  const { put, input, list } = await library();
  const anchor = (await input()).anchor;
  await put(await input({ note: "2", anchor: { ...anchor, progress: 0.8 } }));
  await put(await input({ note: "1", anchor: { ...anchor, progress: 0.2 } }));
  expect((await list()).map(({ note }: { note: string }) => note)).toEqual(["1", "2"]);
});
