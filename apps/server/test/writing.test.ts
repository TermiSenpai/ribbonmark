import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { purgeTrash } from "../src/creating/trash.ts";
import { chapterSnapshots, chapters } from "../src/db/schema.ts";
import { fingerprint, picture, sampleWork, startServer, temporaryFolder, writeWork } from "./helpers.ts";

const text = (value: string, id = "b1") => ({
  version: 1,
  blocks: [{ id, type: "paragraph", content: [{ type: "text", text: value }] }],
  footnotes: [],
});

async function writing() {
  const server = await startServer();
  const { request, get } = server;
  const { body: work } = await request("POST", "/works", {
    title: "Cuentos",
    language: "es",
    kind: "short-story",
    authors: ["Inés"],
  });
  const save = async (chapterId: string, value: string, more: object = {}) => {
    const { version } = await get(`/chapters/${chapterId}/draft`);
    const body = { title: "Uno", document: text(value), baseVersion: version, ...more };
    return request("PUT", `/chapters/${chapterId}/draft`, body);
  };
  const publish = async (chapterId: string) => {
    const { version } = await get(`/chapters/${chapterId}/draft`);
    return request("POST", `/chapters/${chapterId}/publish`, { version });
  };
  const add = async (afterId?: string) =>
    (await request("POST", `/works/${work.id}/chapters`, afterId ? { afterId } : {})).body.id as string;
  const manuscript = () => get(`/works/${work.id}/manuscript`);
  return {
    ...server,
    workId: work.id as string,
    first: work.chapterId as string,
    save,
    publish,
    add,
    manuscript,
  };
}

test("a new work starts with an empty chapter that only its author sees", async () => {
  const { get, request, workId, first, manuscript } = await writing();
  expect(await get("/works")).toEqual([]);
  expect((await request("GET", `/works/${workId}`)).status).toBe(404);
  expect((await request("GET", `/chapters/${first}`)).status).toBe(404);
  expect(await manuscript()).toMatchObject({
    work: { title: "Cuentos", authors: ["Inés"], kind: "short-story", readingProfile: "flow" },
    chapters: [{ id: first, number: "1", title: null, words: 0, published: false, pending: false }],
  });
  expect(await get("/creations")).toMatchObject([{ id: workId, chapterCount: 1, published: 0, pending: 0 }]);
  expect(await get(`/chapters/${first}/draft`)).toMatchObject({
    workId,
    title: null,
    version: 0,
    savedAt: null,
    published: false,
    document: { blocks: [] },
  });
});

test("what is written is seen by readers when it is published, and not before", async () => {
  const { get, first, save, publish, workId, manuscript } = await writing();
  expect((await save(first, "La sal lo cubría todo.")).body.version).toBe(1);
  expect(await get("/works")).toEqual([]);
  expect((await get("/search?q=sal")).passages).toEqual([]);
  expect((await manuscript()).chapters[0]).toMatchObject({ title: "Uno", words: 5, pending: true });

  expect((await publish(first)).status).toBe(200);
  const [work] = await get("/works");
  expect(work).toMatchObject({ id: workId, chapterCount: 1, words: 5, newChapters: [], available: true });
  expect(await get(`/chapters/${first}`)).toMatchObject({
    title: "Uno",
    revision: 1,
    document: text("La sal lo cubría todo."),
  });
  expect((await get("/search?q=sal")).passages).toHaveLength(1);
  expect((await manuscript()).chapters[0]).toMatchObject({ published: true, pending: false });

  await save(first, "La sal ya no estaba.");
  expect((await get(`/chapters/${first}`)).document).toEqual(text("La sal lo cubría todo."));
  expect((await manuscript()).chapters[0]).toMatchObject({ published: true, pending: true });
  await publish(first);
  expect(await get(`/chapters/${first}`)).toMatchObject({
    revision: 2,
    document: text("La sal ya no estaba."),
  });
});

test("a chapter published later is announced as new", async () => {
  const { get, first, add, save, publish } = await writing();
  await save(first, "Uno");
  await publish(first);
  const second = await add();
  await save(second, "Dos");
  await publish(second);
  const [work] = await get("/works");
  expect(work.newChapters.map((chapter: { id: string }) => chapter.id)).toEqual([second]);
});

test("publishing the whole work at once announces nothing: all of it is new", async () => {
  const { get, request, workId, first, add, save } = await writing();
  await save(first, "Uno");
  await save(await add(), "Dos", { title: "Dos" });
  await add();
  expect((await request("POST", `/works/${workId}/publish`)).body).toEqual({ published: 2 });
  expect(await get("/works")).toMatchObject([{ chapterCount: 2, newChapters: [] }]);
});

test("lines left empty are not published", async () => {
  const { get, request, first, publish } = await writing();
  const document = text("Uno");
  document.blocks.push({ id: "b2", type: "paragraph", content: [] });
  await request("PUT", `/chapters/${first}/draft`, { title: "", document, baseVersion: 0 });
  expect((await get(`/chapters/${first}/draft`)).document.blocks).toHaveLength(2);
  await publish(first);
  expect(await get(`/chapters/${first}`)).toMatchObject({ title: null, document: text("Uno") });
});

test("a change made over an old version does not erase the newer one", async () => {
  const { request, get, first, save } = await writing();
  await save(first, "Desde el ordenador");
  const stale = { title: "Uno", document: text("Desde el móvil"), baseVersion: 0 };
  expect(await request("PUT", `/chapters/${first}/draft`, stale)).toEqual({
    status: 409,
    body: { error: "draft.conflict" },
  });
  expect((await get(`/chapters/${first}/draft`)).document).toEqual(text("Desde el ordenador"));

  // When its author chooses it anyway, the other one stays in the history.
  expect((await request("PUT", `/chapters/${first}/draft`, { ...stale, force: true })).status).toBe(200);
  const history = await get(`/chapters/${first}/history`);
  expect(history).toMatchObject([{ kind: "saved", words: 3 }]);
  expect(await get(`/chapters/${first}/history/${history[0].id}`)).toEqual({
    title: "Uno",
    document: text("Desde el ordenador"),
  });
});

test("publishing also notices that the text changed somewhere else", async () => {
  const { request, first, save } = await writing();
  await save(first, "Uno");
  await save(first, "Dos");
  expect((await request("POST", `/chapters/${first}/publish`, { version: 1 })).status).toBe(409);
  // Nor does a page that was left open with the text of before publishing.
  expect((await request("POST", `/chapters/${first}/publish`, { version: 2 })).status).toBe(200);
  const late = { title: "Uno", document: text("Uno y medio"), baseVersion: 2 };
  expect((await request("PUT", `/chapters/${first}/draft`, late)).status).toBe(409);
});

test("the history has what was published and copies made every few minutes", async () => {
  const { get, request, first, save, publish } = await writing();
  await save(first, "Uno");
  await save(first, "Uno dos");
  expect(await get(`/chapters/${first}/history`)).toHaveLength(1);
  await save(first, "Uno dos tres");
  expect(await get(`/chapters/${first}/history`)).toHaveLength(1);
  await save(first, "Uno dos tres cuatro", { keepPrevious: true });
  await publish(first);
  const history = await get(`/chapters/${first}/history`);
  expect(history.map((entry: { kind: string; words: number }) => [entry.kind, entry.words])).toEqual([
    ["published", 4],
    ["saved", 3],
    ["saved", 1],
  ]);
  expect((await get(`/chapters/${first}/history/${history[0].id}`)).document).toEqual(
    text("Uno dos tres cuatro"),
  );
  expect((await request("GET", `/chapters/${first}/history/nope`)).status).toBe(404);
});

test("only the last copies are kept", async () => {
  const { first, save, get } = await writing();
  for (let index = 0; index < 56; index++) await save(first, `Texto ${index}`, { keepPrevious: true });
  expect(await get(`/chapters/${first}/history`)).toHaveLength(50);
});

test("changes that were not published can be thrown away", async () => {
  const { request, get, first, save, publish } = await writing();
  await save(first, "Uno");
  await publish(first);
  await save(first, "Dos");
  expect((await request("DELETE", `/chapters/${first}/draft`)).status).toBe(204);
  expect(await get(`/chapters/${first}/draft`)).toMatchObject({ savedAt: null, document: text("Uno") });
  expect(await get(`/chapters/${first}/history`)).toMatchObject([
    { kind: "saved", words: 1 },
    { kind: "published" },
  ]);
});

test("chapters are put in order, and their numbers follow", async () => {
  const { request, workId, first, add, manuscript } = await writing();
  const last = await add();
  const middle = await add(first);
  const order = async () =>
    (await manuscript()).chapters.map((chapter: { id: string; number: string }) => [
      chapter.id,
      chapter.number,
    ]);
  expect(await order()).toEqual([
    [first, "1"],
    [middle, "2"],
    [last, "3"],
  ]);
  const put = (chapterIds: string[]) => request("PUT", `/works/${workId}/chapters/order`, { chapterIds });
  expect((await put([last, first, middle])).status).toBe(204);
  expect(await order()).toEqual([
    [last, "1"],
    [first, "2"],
    [middle, "3"],
  ]);
  expect((await put([last, first])).status).toBe(400);
});

test("the data and the cover of a work are changed, and checked", async () => {
  const { request, get, app, workId, first, save, publish, manuscript } = await writing();
  await save(first, "Uno");
  await publish(first);
  const { work } = await manuscript();
  const put = (changes: object) => request("PUT", `/works/${workId}/data`, { ...work, ...changes });
  expect((await put({ title: " La sal ", genres: ["Misterio"], year: 2026 })).status).toBe(204);
  expect((await get("/works"))[0]).toMatchObject({ title: "La sal", genres: ["Misterio"], year: 2026 });
  expect((await put({ title: "" })).status).toBe(400);
  expect((await put({ kind: "unknown" })).status).toBe(400);

  const cover = await app.inject({
    method: "POST",
    url: `/api/works/${workId}/assets`,
    headers: { "content-type": "application/octet-stream" },
    payload: await picture(20, 30),
  });
  const { src } = cover.json();
  expect((await request("PUT", `/works/${workId}/cover`, { assetId: src })).status).toBe(204);
  expect((await get("/works"))[0].coverAssetId).toBe(src);
  expect((await request("PUT", `/works/${workId}/cover`, { assetId: "nope" })).status).toBe(404);
});

test("notes stay in their sentence when a new version is published", async () => {
  const { request, get, first, save, publish } = await writing();
  await save(first, "La primera noche no durmió nadie en la casa del farero.");
  await publish(first);
  const now = new Date().toISOString();
  await request("PUT", "/annotations/018f2f6e-0000-7000-8000-000000000001", {
    chapterId: first,
    kind: "highlight",
    color: "yellow",
    note: "",
    createdAt: now,
    updatedAt: now,
    anchor: {
      contentRevision: 1,
      start: { blockId: "b1", offset: 17 },
      end: { blockId: "b1", offset: 32 },
      quote: "no durmió nadie",
      before: "La primera noche ",
      after: " en la casa",
      progress: 0.3,
    },
  });
  await save(first, "Aquella primera noche no durmió nadie en la casa del farero.");
  await publish(first);
  const [note] = await get("/annotations");
  expect(note).toMatchObject({ located: true, anchor: { contentRevision: 2, start: { offset: 22 } } });
});

async function linked() {
  const folder = await temporaryFolder();
  await writeWork(folder, await sampleWork());
  const server = await startServer({ linkedFolders: [folder] });
  const [work] = await server.get("/works");
  return { ...server, folder, work };
}

test("a work read from a folder cannot be written, only copied", async () => {
  const { app, request, get, work, folder } = await linked();
  const before = await fingerprint(folder);
  const [chapter] = (await get(`/works/${work.id}`)).chapters;
  const refused = { status: 409, body: { error: "work.linked" } };
  const draft = { title: "x", document: text("x"), baseVersion: 0 };
  expect(await request("GET", `/works/${work.id}/manuscript`)).toEqual(refused);
  expect(await request("PUT", `/chapters/${chapter.id}/draft`, draft)).toEqual(refused);
  expect(await request("POST", `/works/${work.id}/chapters`, {})).toEqual(refused);
  expect(await request("PUT", `/works/${work.id}/chapters/order`, { chapterIds: [] })).toEqual(refused);

  await request("PUT", `/chapters/${chapter.id}/position`, {
    locator: {
      chapterId: chapter.id,
      contentRevision: 1,
      target: { type: "block", blockId: "x", charOffset: 3 },
      chapterProgress: 0.5,
    },
    readAt: new Date().toISOString(),
    finished: false,
  });
  const { status, body } = await request("POST", `/works/${work.id}/copy`, { title: "La sal, copia" });
  expect(status).toBe(200);
  const copy = await get(`/works/${body.id}`);
  expect(copy).toMatchObject({
    title: "La sal, copia",
    folder: null,
    chapterCount: 2,
    reading: { chapterProgress: 0.5 },
  });
  expect(copy.coverAssetId).not.toBe(work.coverAssetId);
  const original = await get(`/chapters/${chapter.id}`);
  const copied = await get(`/chapters/${copy.chapters[0].id}`);
  const ids = (item: { document: { blocks: { id: string }[] } }) =>
    item.document.blocks.map((block) => block.id);
  expect(ids(copied)).toEqual(ids(original));
  const media = copied.document.blocks.find((block: { type: string }) => block.type === "media").media;
  expect((await app.inject(`/api/assets/${media.src}`)).statusCode).toBe(200);
  expect(copied.position.locator.chapterId).toBe(copied.id);
  expect((await request("PUT", `/chapters/${copied.id}/draft`, { ...draft })).status).toBe(200);
  expect(await fingerprint(folder)).toBe(before);
});

test("what waits in the trash is not found anywhere, and comes back whole", async () => {
  const { request, get, workId, first, add, save, publish, manuscript } = await writing();
  await save(first, "La sal");
  await publish(first);
  const second = await add();
  await save(second, "La sal otra vez");
  await publish(second);

  expect((await request("DELETE", `/chapters/${first}`)).status).toBe(204);
  expect((await get(`/works/${workId}`)).chapters.map((c: { number: string }) => c.number)).toEqual(["1"]);
  expect((await request("GET", `/chapters/${first}/draft`)).status).toBe(404);
  const [chapter] = await get("/trash");
  expect(chapter).toMatchObject({ type: "chapter", id: first, title: "Uno", workTitle: "Cuentos" });
  expect(Date.parse(chapter.expiresAt) - Date.parse(chapter.removedAt)).toBe(30 * 86_400_000);
  expect((await request("POST", `/trash/chapter/${first}/restore`)).status).toBe(204);
  expect((await manuscript()).chapters.map((c: { id: string }) => c.id)).toEqual([first, second]);

  await request("DELETE", `/works/${workId}`);
  expect(await get("/works")).toEqual([]);
  expect(await get("/creations")).toEqual([]);
  expect((await get("/search?q=sal")).passages).toEqual([]);
  expect((await request("GET", `/chapters/${first}`)).status).toBe(404);
  expect(await get("/trash")).toMatchObject([{ type: "work", id: workId, chapterCount: 2, linked: false }]);
  await request("POST", `/trash/work/${workId}/restore`);
  expect(await get("/works")).toMatchObject([{ chapterCount: 2 }]);

  await request("DELETE", `/chapters/${second}`);
  expect((await request("DELETE", `/trash/chapter/${second}`)).status).toBe(204);
  expect((await request("DELETE", `/trash/chapter/${first}`)).status).toBe(404);
  expect(await get("/trash")).toEqual([]);
  await request("DELETE", `/works/${workId}`);
  expect((await request("DELETE", "/trash")).status).toBe(204);
  expect(await get("/trash")).toEqual([]);
});

test("the trash empties itself after thirty days", async () => {
  const { db, request, get, workId, add } = await writing();
  await request("DELETE", `/chapters/${await add()}`);
  await request("DELETE", `/works/${workId}`);
  const days = (count: number) => new Date(Date.now() + count * 86_400_000);
  purgeTrash(db, days(29));
  expect(await get("/trash")).toHaveLength(1);
  purgeTrash(db, days(31));
  expect(await get("/trash")).toEqual([]);
  expect(db.select().from(chapters).all()).toEqual([]);
});

test("a work of a folder that is removed does not come back by itself", async () => {
  const { request, get, dataDir, close, folder, work } = await linked();
  const before = await fingerprint(folder);
  await request("DELETE", `/works/${work.id}`);
  await request("POST", "/library/refresh");
  expect(await get("/works")).toEqual([]);
  expect(await get("/trash")).toMatchObject([{ linked: true }]);
  await request("DELETE", "/trash");
  expect(await fingerprint(folder)).toBe(before);
  await close();
  const again = await startServer({ dataDir, linkedFolders: [folder] });
  expect(await again.get("/works")).toEqual([]);
  // Unless it is asked for.
  expect((await again.request("POST", "/folders/link", { path: folder })).status).toBe(200);
  expect(await again.get("/works")).toHaveLength(1);
});

test("the data says how the chapters of before are kept", async () => {
  const { db, first, save } = await writing();
  await save(first, "Uno");
  await save(first, "Dos");
  expect(db.select().from(chapterSnapshots).where(eq(chapterSnapshots.chapterId, first)).all()).toHaveLength(
    1,
  );
  expect(db.select().from(chapters).get()).toMatchObject({ draftVersion: 2, revision: 0 });
});
