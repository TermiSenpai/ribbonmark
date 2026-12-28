import { randomUUID } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ImportDetail, ImportSummary, WorkDetail } from "@app/api-contract";
import { blockText, type ContentDocument, createAnchor, createLocator, documentMedia } from "@app/content";
import { describe, expect, test, vi } from "vitest";
import { pdf, protectedPdf } from "../../../packages/importers/test/pdf-file.ts";
import { collectGarbage } from "../src/maintenance.ts";
import { picture, sampleWork, startServer } from "./helpers.ts";
import { begin, everything, finish, read, type Server, send, settled, workData } from "./import-files.ts";
import { epub, zip } from "./zip.ts";

// Every server starts its own reading process.
vi.setConfig({ testTimeout: 30_000 });

const documentOf = async (server: Server, chapterId: string): Promise<ContentDocument> =>
  (await server.get(`/chapters/${chapterId}`)).document;
const texts = async (server: Server, work: WorkDetail) =>
  Promise.all(work.chapters.map(async ({ id }) => (await documentOf(server, id)).blocks.map(blockText)));

const book = {
  title: "El faro",
  author: "Nora Vidal",
  chapters: [
    ["Capítulo 1: La sal", "La primera noche no durmió nadie en la casa.", "Amaneció tarde."],
    ["Capítulo 2: La luz", "A las diez y media se apagó la luz del faro.", "Todos miraron hacia el mar."],
    ["Capítulo 3: El regreso", "El barco volvió sin nadie a bordo aquella mañana."],
  ] as [string, ...string[]][],
};

describe("reading files", () => {
  test("an EPUB is reviewed before it is in the library", async () => {
    const server = await startServer();
    const detail = await read(server, { "faro.epub": await epub(book) });
    expect(detail).toMatchObject({
      name: "faro.epub",
      others: 0,
      state: "ready",
      files: 1,
      chapters: 3,
      works: [],
    });
    expect(detail.units).toHaveLength(1);
    expect(detail.units[0]).toMatchObject({
      name: "faro.epub",
      error: null,
      format: "epub",
      work: { title: "El faro", authors: ["Nora Vidal"], language: "es" },
      hasCover: false,
      pattern: null,
      duplicates: [],
    });
    expect(detail.units[0]!.chapters.map(({ title, words }) => [title, words])).toEqual([
      ["Capítulo 1: La sal", 11],
      ["Capítulo 2: La luz", 16],
      ["Capítulo 3: El regreso", 9],
    ]);
    expect(await server.get(`/imports/${detail.id}/units/0/chapters/1`)).toEqual({
      title: "Capítulo 2: La luz",
      blocks: [
        { type: "paragraph", text: "A las diez y media se apagó la luz del faro.", words: 11 },
        { type: "paragraph", text: "Todos miraron hacia el mar.", words: 5 },
      ],
    });
    expect(await server.get("/works")).toEqual([]);
  });

  test("one file that fails does not stop the others", async () => {
    const server = await startServer();
    const detail = await read(server, {
      "roto.epub": "esto no es un zip",
      "faro.epub": await epub(book),
      "comic.cbr": "Rar!",
      "nota.txt": "Una nota corta.",
    });
    expect(detail.state).toBe("ready");
    expect(detail.units.map(({ name, error }) => [name, error])).toEqual([
      ["comic.cbr", "import.unsupported"],
      ["faro.epub", null],
      ["nota.txt", null],
      ["roto.epub", "import.damaged"],
    ]);
  });

  test("several files are in the order of their names, however they came", async () => {
    const server = await startServer();
    const id = await begin(server, {
      "parte 10.txt": "Décima parte.",
      "parte 9.epub": await epub(book),
      "parte 2.txt": "Segunda parte.",
      "Parte 1/uno.md": "# Uno\n\nPrimera parte.",
    });
    expect(await server.get(`/imports/${id}`)).toMatchObject({ name: "Parte 1", others: 3, files: 4 });
    await server.request("POST", `/imports/${id}/read`);
    const detail = await settled(server, id);
    expect(detail.units.map(({ name }) => name)).toEqual([
      "Parte 1/uno.md",
      "parte 2.txt",
      "parte 9.epub",
      "parte 10.txt",
    ]);
    const textOf = async (unit: number) =>
      (await server.get(`/imports/${id}/units/${unit}/chapters/0`)).blocks[0].text;
    expect(await textOf(1)).toBe("Segunda parte.");
    expect(await textOf(2)).toBe("La primera noche no durmió nadie en la casa.");
    const { works } = await finish(server, id, { type: "each", units: [{ unit: 2 }] });
    expect(works[0]).toMatchObject({ title: "El faro", chapters: 3 });
  });

  test("the pages of a PDF are pictures whose text can be found", async () => {
    const server = await startServer();
    const outline = [
      { title: "1. La sal", page: 0 },
      { title: "2. La luz", page: 2 },
    ];
    const pages = [["La primera noche"], ["no durmió nadie."], ["Se apagó la luz del faro."]];
    const detail = await read(server, {
      "faro.pdf": pdf({ title: "El faro", author: "Nora Vidal", pages, outline }),
      "roto.pdf": "%PDF-1.7",
      "secreto.pdf": protectedPdf,
      "nota.txt": "Una nota corta.",
    });
    expect(detail.units.map(({ name, error }) => [name, error])).toEqual([
      ["faro.pdf", null],
      ["nota.txt", null],
      ["roto.pdf", "import.damaged"],
      ["secreto.pdf", "import.protected"],
    ]);
    expect(detail.units[0]).toMatchObject({ format: "pdf", hasCover: true, work: { title: "El faro" } });
    const cover = await server.app.inject(`/api/imports/${detail.id}/units/0/cover`);
    expect(cover.headers["content-type"]).toBe("image/webp");

    const { works } = await finish(server, detail.id, { type: "each", units: [{ unit: 0 }] });
    const work: WorkDetail = await server.get(`/works/${works[0]!.id}`);
    expect(work).toMatchObject({ title: "El faro", authors: ["Nora Vidal"], pages: 3 });
    expect(work.chapters).toMatchObject([
      { number: "1", title: "La sal", pages: 2 },
      { number: "2", title: "La luz", pages: 1 },
    ]);
    const [page] = documentMedia(await documentOf(server, work.chapters[1]!.id));
    expect(page).toMatchObject({
      kind: "image",
      width: 1600,
      height: 2133,
      text: "Se apagó la luz del faro.",
    });
    expect((await server.get("/search?q=durmio")).passages).toMatchObject([{ chapterTitle: "La sal" }]);
  });

  test("when nothing can be read, the import has failed and says why", async () => {
    const server = await startServer();
    expect(await read(server, { "roto.epub": "nada" })).toMatchObject({
      state: "failed",
      error: "import.damaged",
    });
    expect(await read(server, { "foto.raw": await picture(4, 4) })).toMatchObject({
      state: "failed",
      error: "import.nothing",
    });
  });

  test("what was sent can be seen and taken out before it is read", async () => {
    const server = await startServer();
    const id = await begin(server, {
      "faro.epub": await epub(book),
      "La sal/01.md": "# Uno\n\nTexto.",
      "La sal/medios/a.png": await picture(4, 4),
      "La salida.txt": "Otra cosa.",
    });
    const received = async () =>
      ((await server.get(`/imports/${id}`)) as ImportDetail).received.map(({ name, files }) => [name, files]);
    expect(await received()).toEqual([
      ["faro.epub", 1],
      ["La sal", 2],
      ["La salida.txt", 1],
    ]);
    const remove = (name: string) =>
      server.request("DELETE", `/imports/${id}/files?name=${encodeURIComponent(name)}`);
    expect((await remove("La sal")).status).toBe(204);
    expect((await remove("faro.epub")).status).toBe(204);
    expect((await remove("faro.epub")).status).toBe(404);
    expect(await received()).toEqual([["La salida.txt", 1]]);
    expect(await readdir(join(server.dataDir, "imports", id, "files"))).toHaveLength(1);
    await send(server, id, "otro.txt", "Más.");
    expect(await received()).toHaveLength(2);
    await server.request("POST", `/imports/${id}/read`);
    expect((await remove("otro.txt")).status).toBe(409);
    expect((await settled(server, id)).units.map(({ name }) => name)).toEqual(["La salida.txt", "otro.txt"]);
  });

  test("the text of a chapter says what each of its blocks has", async () => {
    const server = await startServer();
    const files = { "mapa.png": await picture(64, 32) };
    const chapters: typeof book.chapters = [
      ["Uno", '<p><img src="mapa.png" alt="Un mapa"/></p>', "Sigue el texto."],
    ];
    const detail = await read(server, { "x.epub": await epub({ title: "X", chapters, files }) });
    const { blocks } = await server.get(`/imports/${detail.id}/units/0/chapters/0`);
    expect(blocks).toEqual([
      { type: "media", text: "", words: 0, media: { images: 1, animations: 0, videos: 0, audios: 0 } },
      { type: "paragraph", text: "Sigue el texto.", words: 3 },
    ]);
  });

  test("a folder is one work, with its pictures", async () => {
    const server = await startServer();
    const files = Object.fromEntries(
      Object.entries(await sampleWork()).map(([name, data]) => [`La sal/${name}`, data]),
    );
    const detail = await read(server, files);
    expect(detail.units).toHaveLength(1);
    expect(detail.units[0]).toMatchObject({ format: "markdown", hasCover: true, work: { title: "La sal" } });
    expect(detail.units[0]!.chapters.map(({ media }) => media.images)).toEqual([1, 0]);
    const cover = await server.app.inject(`/api/imports/${detail.id}/units/0/cover`);
    expect(cover.headers["content-type"]).toBe("image/webp");
  });

  test("chapters are looked for again with a pattern, and the ones of the file come back", async () => {
    const server = await startServer();
    const source =
      "Día 1. Salida\n\nZarpamos temprano.\n\nDía 2. Calma\n\nNi una ola.\n\nDía 3. Tierra\n\nLlegamos.";
    const detail = await read(server, { "diario.txt": source });
    expect(detail.units[0]!.chapters).toHaveLength(1);
    const split = async (pattern: string | null) => {
      const { status } = await server.request("POST", `/imports/${detail.id}/units/0/split`, { pattern });
      expect(status).toBe(204);
      return (await server.get(`/imports/${detail.id}`)) as ImportDetail;
    };
    const divided = await split("Día {number}");
    expect(divided.chapters).toBe(3);
    expect(divided.units[0]).toMatchObject({ pattern: "Día {number}", matches: 3 });
    expect(divided.units[0]!.chapters.map(({ title }) => title)).toEqual([
      "Día 1. Salida",
      "Día 2. Calma",
      "Día 3. Tierra",
    ]);
    expect(await server.get(`/imports/${detail.id}/units/0/chapters/2`)).toEqual({
      title: "Día 3. Tierra",
      blocks: [{ type: "paragraph", text: "Llegamos.", words: 1 }],
    });
    expect((await split("Jornada {number}")).units[0]).toMatchObject({ matches: 0 });
    expect((await split(null)).units[0]).toMatchObject({ pattern: null, matches: 0 });
  });
});

describe("saving", () => {
  test("a book becomes a work of its own, with its media and its original file", async () => {
    const server = await startServer();
    const files = { "cover.png": await picture(20, 30), "mapa.png": await picture(64, 32) };
    const chapters = [...book.chapters];
    chapters[1] = ["Capítulo 2: La luz", '<p><img src="mapa.png" alt="Un mapa"/></p>', "Nada más."];
    const file = await epub({ ...book, chapters, files });
    const detail = await read(server, { "faro.epub": file });
    const titles = ["La sal", "La luz", "El regreso"];
    const done = await finish(server, detail.id, {
      ...everything(detail),
      chapters: titles.map((title, chapter) => ({ title, parts: [{ unit: 0, chapter }] })),
    });
    expect(done.works).toEqual([{ id: expect.any(String), title: "El faro", chapters: 3 }]);

    const work: WorkDetail = await server.get(`/works/${done.works[0]!.id}`);
    expect(work).toMatchObject({ title: "El faro", written: true, chapterCount: 3, newChapters: [] });
    expect(work.chapters.map(({ number, title }) => [number, title])).toEqual([
      ["1", "La sal"],
      ["2", "La luz"],
      ["3", "El regreso"],
    ]);
    expect(work.chapters[1]!.media.images).toBe(1);
    const [media] = documentMedia(await documentOf(server, work.chapters[1]!.id));
    expect(media).toMatchObject({ kind: "image", alt: "Un mapa", width: 64, height: 32 });
    expect((await server.app.inject(`/api/assets/${media!.src}`)).rawPayload).toEqual(files["mapa.png"]);
    expect((await server.app.inject(`/api/assets/${work.coverAssetId}`)).rawPayload).toEqual(
      files["cover.png"],
    );
    expect((await server.get("/search?q=barco&read=false")).passages).toHaveLength(1);

    // The original stays, and what was only needed to import it is gone.
    const [source] = server.db.$client.prepare("select * from work_sources").all() as { sha256: string }[];
    expect(source).toMatchObject({ name: "faro.epub", format: "epub" });
    const stored = join(server.store.root, server.store.location(source!));
    expect(await readFile(stored)).toEqual(file);
    await collectGarbage(server.db, server.store, new Date(Date.now() + 30 * 86_400_000));
    expect(await readFile(stored)).toEqual(file);
    // It is done as soon as the work is in the library. Its files go right after.
    await vi.waitFor(async () => expect(await readdir(join(server.dataDir, "imports"))).toEqual([]));
  });

  test("chapters are joined, divided, left out, renamed and moved", async () => {
    const server = await startServer();
    const detail = await read(server, { "faro.epub": await epub(book) });
    const part = (chapter: number, from?: number, to?: number) => ({
      unit: 0,
      chapter,
      ...(from === undefined ? {} : { from }),
      ...(to === undefined ? {} : { to }),
    });
    const { works } = await finish(server, detail.id, {
      ...everything(detail),
      firstNumber: 0,
      chapters: [
        { title: "Final", parts: [part(1, 1)] },
        { title: null, parts: [part(0), part(1, 0, 1)] },
      ],
    });
    const work: WorkDetail = await server.get(`/works/${works[0]!.id}`);
    expect(work.chapters.map(({ number, title }) => [number, title])).toEqual([
      ["0", "Final"],
      ["1", null],
    ]);
    expect(await texts(server, work)).toEqual([
      ["Todos miraron hacia el mar."],
      [
        "La primera noche no durmió nadie en la casa.",
        "Amaneció tarde.",
        "Capítulo 2: La luz",
        "A las diez y media se apagó la luz del faro.",
      ],
    ]);
  });

  test("chapters are added after the ones of another work, and show up as new", async () => {
    const server = await startServer();
    const first = await read(server, { "uno.epub": await epub(book) });
    const [work] = (await finish(server, first.id, everything(first))).works;
    const second = await read(server, {
      "dos.epub": await epub({ title: "Otro", chapters: [["Capítulo 4", "Llovió toda la tarde."]] }),
    });
    const plan = everything(second, { target: { type: "add", workId: work!.id }, work: null, cover: null });
    const { works } = await finish(server, second.id, {
      ...plan,
      chapters: [{ title: null, parts: [{ unit: 0, chapter: 0 }] }],
    });
    const after: WorkDetail = await server.get(`/works/${work!.id}`);
    // Which one is the first of them, to read it.
    expect(works).toEqual([
      { id: work!.id, title: "El faro", chapters: 1, firstAdded: after.chapters[3]!.id },
    ]);
    expect(after.chapters.map(({ number }) => number)).toEqual(["1", "2", "3", "4"]);
    expect(after.newChapters.map(({ number }) => number)).toEqual(["4"]);
  });

  test("several files are a work each, and one can be left out", async () => {
    const server = await startServer();
    const detail = await read(server, {
      "a.epub": await epub(book),
      "b.epub": await epub({ title: "Otro", chapters: [["Uno", "Texto."]] }),
      "c.txt": "Una nota corta.",
    });
    const { works } = await finish(server, detail.id, { type: "each", units: [{ unit: 0 }, { unit: 2 }] });
    expect(works.map(({ title, chapters }) => [title, chapters])).toEqual([
      ["El faro", 3],
      ["C", 1],
    ]);
    const work: WorkDetail = await server.get(`/works/${works[0]!.id}`);
    expect(work.chapters.map(({ title }) => title)).toEqual(["La sal", "La luz", "El regreso"]);
  });

  test("the cover can be another picture", async () => {
    const server = await startServer();
    const detail = await read(server, { "faro.epub": await epub(book) });
    const cover = await picture(30, 40);
    expect((await send(server, detail.id, "otra.png", cover, "&cover=true")).statusCode).toBe(204);
    const { works } = await finish(server, detail.id, everything(detail, { cover: "sent" }));
    const work: WorkDetail = await server.get(`/works/${works[0]!.id}`);
    expect((await server.app.inject(`/api/assets/${work.coverAssetId}`)).rawPayload).toEqual(cover);
  });

  test("media that is not what it says is left out, and the chapter tells it", async () => {
    const server = await startServer();
    const chapters: typeof book.chapters = [
      ["Uno", '<p><img src="mapa.png" alt="Un mapa"/></p>', "Sigue el texto."],
    ];
    const files = { "mapa.png": Buffer.from("<svg onload='alert(1)'/>") };
    const detail = await read(server, { "x.epub": await epub({ title: "X", chapters, files }) });
    const { works } = await finish(server, detail.id, everything(detail));
    const work: WorkDetail = await server.get(`/works/${works[0]!.id}`);
    expect(await texts(server, work)).toEqual([["Sigue el texto."]]);
    expect(work.warnings).toEqual([expect.objectContaining({ code: "media.unreadable" })]);
  });

  test("what is imported is not among the drafts until something is written in it", async () => {
    const server = await startServer();
    const detail = await read(server, { "faro.epub": await epub(book) });
    const [work] = (await finish(server, detail.id, everything(detail))).works;
    expect(await server.get("/creations")).toEqual([]);
    const chapterId = (await server.get(`/works/${work!.id}`)).chapters[0].id;
    const draft = await server.get(`/chapters/${chapterId}/draft`);
    await server.request("PUT", `/chapters/${chapterId}/draft`, {
      title: "Otro",
      document: draft.document,
      baseVersion: draft.version,
    });
    expect(await server.get("/creations")).toHaveLength(1);
  });
});

describe("duplicates", () => {
  test("the same file and the same title are told apart", async () => {
    const server = await startServer();
    const file = await epub(book);
    const first = await read(server, { "faro.epub": file });
    const [work] = (await finish(server, first.id, everything(first))).works;
    const again = await read(server, {
      "copia.epub": file,
      "otra.epub": await epub({ ...book, chapters: [["Uno", "Otro texto."]] }),
      "ajena.epub": await epub({ ...book, author: "Otra Persona" }),
    });
    const same = { workId: work!.id, title: "El faro", replaceable: true };
    expect(again.units.map(({ duplicates }) => duplicates)).toEqual([
      [],
      [expect.objectContaining({ ...same, reason: "file" })],
      [expect.objectContaining({ ...same, reason: "title" })],
    ]);
  });

  test("replacing a work that is being read keeps the line and the notes", async () => {
    const server = await startServer();
    const first = await read(server, { "faro.epub": await epub(book) });
    const [{ id: workId }] = (await finish(server, first.id, everything(first))).works as unknown as [
      { id: string },
    ];
    const before: WorkDetail = await server.get(`/works/${workId}`);
    const chapter = before.chapters[1]!;
    const read1 = await documentOf(server, chapter.id);
    const block = read1.blocks[1]!;
    const now = new Date().toISOString();
    const place = { document: read1, chapterId: chapter.id, contentRevision: 1, blockId: block.id };
    await server.request("PUT", `/chapters/${chapter.id}/position`, {
      locator: createLocator({ ...place, charOffset: 6 }),
      readAt: now,
      finished: false,
    });
    const point = (offset: number) => ({ blockId: block.id, offset });
    const note = await server.request("PUT", `/annotations/${randomUUID()}`, {
      chapterId: chapter.id,
      kind: "highlight",
      color: "yellow",
      note: "Aquí",
      anchor: createAnchor(read1, 1, point(6), point(20)),
      createdAt: now,
      updatedAt: now,
    });
    expect(note.status).toBeLessThan(300);

    // A corrected edition: a prologue more, a paragraph more, and one chapter less.
    const next = await epub({
      ...book,
      chapters: [
        ["Prólogo", "Antes de todo hubo un naufragio en la costa."],
        ["Capítulo 1: La sal", "La primera noche no durmió nadie en la casa.", "Amaneció tarde."],
        ["Capítulo 2: La luz del faro", "Era martes.", ...(book.chapters[1]!.slice(1) as string[])],
      ],
    });
    const second = await read(server, { "faro-2.epub": next });
    await finish(
      server,
      second.id,
      everything(second, {
        target: { type: "replace", workId },
        firstNumber: 0,
        work: workData({ title: "El faro", synopsis: "Nueva" }),
      }),
    );

    const after: WorkDetail = await server.get(`/works/${workId}`);
    expect(after.synopsis).toBe("Nueva");
    expect(after.chapters.map(({ id, number }) => [id === chapter.id, number])).toEqual([
      [false, "0"],
      [false, "1"],
      [true, "2"],
    ]);
    expect(after.chapters[1]!.id).toBe(before.chapters[0]!.id);
    expect(after.reading?.chapterId).toBe(chapter.id);
    const document = await documentOf(server, chapter.id);
    expect(document.blocks.find(({ id }) => id === block.id)).toEqual(block);
    const [kept] = await server.get("/annotations");
    expect(kept).toMatchObject({ note: "Aquí", located: true, anchor: { contentRevision: 2 } });
    // The chapter that is no longer there can still be brought back.
    expect((await server.get("/trash")).map((item: { title: string }) => item.title)).toEqual([
      "Capítulo 3: El regreso",
    ]);
  });
});

describe("whatever happens", () => {
  test("an import goes on where it was when the server starts again", async () => {
    const server = await startServer();
    const id = await begin(server, { "faro.epub": await epub(book) });
    await server.request("POST", `/imports/${id}/read`);
    await server.close();
    const again = await startServer({ dataDir: server.dataDir });
    const detail = await settled(again, id);
    expect(detail).toMatchObject({ state: "ready", chapters: 3 });

    await again.request("POST", `/imports/${id}/finish`, everything(detail));
    await again.close();
    const last = await startServer({ dataDir: server.dataDir });
    expect(await settled(last, id)).toMatchObject({ state: "done" });
    expect((await last.get("/works")).map((work: WorkDetail) => work.chapterCount)).toEqual([3]);
    expect((await last.get("/search?q=barco&read=false")).passages).toHaveLength(1);
  });

  test("it can be cancelled at any time, and leaves nothing behind", async () => {
    const server = await startServer();
    const id = await begin(server, { "faro.epub": await epub(book) });
    await server.request("POST", `/imports/${id}/read`);
    expect((await server.request("DELETE", `/imports/${id}`)).status).toBe(204);
    expect((await server.request("GET", `/imports/${id}`)).status).toBe(404);
    expect(await server.get("/imports")).toEqual([]);
    const other = await read(server, { "faro.epub": await epub(book) });
    expect(other.state).toBe("ready");
    expect(await readdir(join(server.dataDir, "imports"))).toEqual([other.id]);
  });

  test("a file that takes too long or too much memory is given up", async () => {
    const slow = await startServer({ importLimits: { readMs: 1 } });
    expect(await read(slow, { "faro.epub": await epub(book) })).toMatchObject({
      state: "failed",
      error: "import.tooLarge",
    });
    const small = await startServer({ importLimits: { memoryMb: 48 } });
    const heavy = Array.from({ length: 400_000 }, (_, index) => `Línea ${index}.`).join("\n\n");
    const detail = await read(small, { "a.zip": await zip({ "a.txt": heavy }), "b.txt": "Una nota corta." });
    expect(detail.units.map(({ error }) => error)).toEqual(["import.tooLarge", null]);
  });

  test("names cannot leave the folder of the import", async () => {
    const server = await startServer();
    const { id } = (await server.request("POST", "/imports")).body;
    for (const name of ["../../app.db", "/etc/passwd", "C:\\x.txt", "a/../../b.txt", ""]) {
      expect((await send(server, id, name, "x")).statusCode).toBe(400);
    }
    expect(await readdir(join(server.dataDir, "imports", id, "files")).catch(() => [])).toEqual([]);
  });

  test("steps out of order are refused", async () => {
    const server = await startServer();
    const { id } = (await server.request("POST", "/imports")).body;
    expect((await server.request("POST", `/imports/${id}/read`)).body).toEqual({ error: "import.nothing" });
    const detail = await read(server, { "faro.epub": await epub(book) });
    const early = await server.request("POST", `/imports/${id}/finish`, everything(detail));
    expect(early).toMatchObject({ status: 409, body: { error: "import.notReady" } });
    const plan = everything(detail);
    const unknown = { ...plan, chapters: [{ title: null, parts: [{ unit: 0, chapter: 99 }] }] };
    expect((await server.request("POST", `/imports/${detail.id}/finish`, unknown)).status).toBe(400);
    expect((await server.request("GET", `/imports/${detail.id}/units/3/chapters/0`)).status).toBe(404);
    expect((await send(server, detail.id, "x.txt", "x")).statusCode).toBe(409);
    const list: ImportSummary[] = await server.get("/imports");
    expect(list.map(({ state }) => state)).toEqual(["ready", "receiving"]);
  });

  test("a bomb, and a path that goes out of the file, end in a notice", async () => {
    const server = await startServer();
    const bomb = await zip({ "a.txt": Buffer.alloc(80 * 1024 ** 2) });
    const hostile = await zip({ "aa/bb.txt": "x" });
    // The library that writes the files does not allow it: the name is changed by hand, with the same length.
    for (let at = hostile.indexOf("aa/bb"); at !== -1; at = hostile.indexOf("aa/bb", at))
      hostile.write("../bb", at);
    const detail = await read(server, { "bomba.zip": bomb, "buena.txt": "Una nota.", "fuera.zip": hostile });
    expect(detail.units.map(({ error }) => error)).toEqual(["import.tooLarge", null, "import.damaged"]);
    await writeFile(join(server.dataDir, "sigue"), "vivo");
    expect((await server.get("/health")).status).toBe("ok");
  });
});
