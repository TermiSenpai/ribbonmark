import type { ImportDetail, ImportPlan, WorkDetail } from "@app/api-contract";
import { type ContentDocument, documentMedia } from "@app/content";
import { openArchive } from "@app/importers";
import { expect, test, vi } from "vitest";
import { picture, startServer } from "./helpers.ts";
import { everything, finish, read, type Server } from "./import-files.ts";
import { zip } from "./zip.ts";

vi.setConfig({ testTimeout: 30_000 });

/** The first bytes that tell what each one is, and something that makes them different. */
const video = Buffer.concat([
  Buffer.from("\0\0\0\x18ftypmp42\0\0\0\0mp42isom", "latin1"),
  Buffer.alloc(5000, 7),
]);
const audio = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(4000, 9)]);
const captions = "WEBVTT\n\n00:00.000 --> 00:02.000\nEl mar.\n";

const files = async () => ({
  "work.yaml":
    'title: "La sal: segunda parte"\nauthors: [Inés, Bruno]\nlanguage: es\nseries: Costa\nseriesNumber: 2\ngenres: [Misterio]\n',
  "cover.png": await picture(20, 30),
  "media/faro.png": await picture(64, 32),
  "media/mar.mp4": video,
  "media/mar.png": await picture(32, 18, "#113355"),
  "media/mar.vtt": captions,
  "media/viento.mp3": audio,
  "01-el-faro.md":
    '# El faro\n\nNadie **durmió** en la casa[^1].\n\n![Un faro](media/faro.png "De noche")\n\n***\n\n![El mar](media/mar.mp4)\n\n[^1]: Ni el perro.',
  "02-la-sal.md": "# La sal\n\n![Viento](media/viento.mp3)\n\n> La sal lo cubría todo.\n\nY *amaneció*.",
});

const library = async () => {
  const server = await startServer();
  const detail = await read(server, { "sal.zip": await zip(await files()) });
  const { works } = await finish(server, detail.id, everything(detail));
  return { server, id: works[0]!.id };
};

/** All that a reader sees, with the content of the files in the place of their ids. */
async function content(server: Server, id: string) {
  const work: WorkDetail = await server.get(`/works/${id}`);
  const media = async (asset: string) => (await server.app.inject(`/api/assets/${asset}`)).rawPayload;
  const chapters = [];
  for (const { id: chapterId, number, title } of work.chapters) {
    const { document } = (await server.get(`/chapters/${chapterId}`)) as { document: ContentDocument };
    const inside = new Map<string, string>();
    for (const item of documentMedia(document)) {
      for (const key of [item.src, ...(item.kind === "video" ? [item.poster, item.captions] : [])]) {
        if (key) inside.set(key, (await media(key)).toString("base64"));
      }
    }
    const text = JSON.parse(
      JSON.stringify(document, (key, value) =>
        key === "id" || key === "footnoteId" ? undefined : (inside.get(value) ?? value),
      ),
    );
    chapters.push({ number, title, text });
  }
  const { title, authors, language, series, seriesNumber, genres } = work;
  const cover = work.coverAssetId && (await media(work.coverAssetId)).toString("base64");
  return { title, authors, language, series, seriesNumber, genres, cover, chapters };
}

const download = (server: Server, id: string, format: string) =>
  server.app.inject(`/api/works/${id}/export?format=${format}`);

test("a work with every kind of media goes out and comes back the same, in the three formats", async () => {
  const { server, id } = await library();
  const before = await content(server, id);
  expect(JSON.stringify(before.chapters[0]!.text)).toContain(video.toString("base64"));
  for (const [format, name] of [
    ["epub", "sal.epub"],
    ["markdown", "sal.zip"],
    ["package", "sal.zip"],
  ] as const) {
    const response = await download(server, id, format);
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe(
      format === "epub" ? "application/epub+zip" : "application/zip",
    );
    expect(response.headers["content-disposition"]).toBe("attachment");
    const detail: ImportDetail = await read(server, { [name]: response.rawPayload });
    expect(detail.units.map(({ error, warnings }) => [error, warnings])).toEqual([[null, []]]);
    const { works } = await finish(server, detail.id, everything(detail));
    expect(await content(server, works[0]!.id)).toEqual(before);
  }
});

test("an EPUB starts with its type, without compressing it", async () => {
  const { server, id } = await library();
  const { rawPayload } = await download(server, id, "epub");
  expect(rawPayload.subarray(30, 58).toString("latin1")).toBe("mimetypeapplication/epub+zip");
  const archive = await openArchive(rawPayload);
  expect(archive.paths[0]).toBe("mimetype");
  archive.close();
});

test("only what can be read goes out, and a work that is not there does not", async () => {
  const { server, id } = await library();
  await server.request("POST", `/works/${id}/chapters`);
  const archive = await openArchive((await download(server, id, "markdown")).rawPayload);
  expect(archive.paths.filter((path) => path.endsWith(".md"))).toHaveLength(2);
  archive.close();
  expect((await download(server, "otra", "epub")).statusCode).toBe(404);
  expect((await download(server, id, "pdf")).statusCode).toBe(400);
});

test("a CBZ comes in, goes out and comes in again the same", async () => {
  const server = await startServer();
  const about = `<ComicInfo><Series>Kumo</Series><Writer>H. Sato</Writer><Manga>YesAndRightToLeft</Manga>
    <Pages><Page Image="0" Bookmark="1. Uno"/><Page Image="2" Bookmark="2. Dos"/></Pages></ComicInfo>`;
  const comic = {
    "ComicInfo.xml": about,
    "01.png": await picture(20, 30, "#110000"),
    "02.png": await picture(20, 30, "#220000"),
    "03.png": await picture(40, 30, "#330000"),
  };
  const add = async (name: string, data: Buffer) => {
    const detail = await read(server, { [name]: data });
    const plan = { type: "each", units: [{ unit: 0 }] } satisfies ImportPlan;
    return (await finish(server, detail.id, plan)).works[0]!.id as string;
  };
  const id = await add("kumo.cbz", await zip(comic));
  const work: WorkDetail = await server.get(`/works/${id}`);
  expect(work).toMatchObject({ title: "Kumo", kind: "manga", readingDirection: "rtl", pages: 3 });
  expect(work.chapters).toMatchObject([
    { number: "1", title: "Uno", pages: 2 },
    { number: "2", title: "Dos", pages: 1 },
  ]);
  const out = await download(server, id, "cbz");
  expect(out.headers["content-type"]).toBe("application/vnd.comicbook+zip");
  const again = await add("otra vez.cbz", out.rawPayload);
  expect(await content(server, again)).toEqual(await content(server, id));
});

test("what is written in the pages can be found", async () => {
  const server = await startServer();
  const source = '# Uno\n\n:::media{text="El último tren salió anoche."}\n![](a.png)\n:::\n';
  const detail = await read(server, {
    "a.zip": await zip({ "01.md": source, "a.png": await picture(9, 9) }),
  });
  await finish(server, detail.id, everything(detail));
  const { passages } = await server.get("/search?q=anoche");
  expect(passages).toMatchObject([{ chapterTitle: "Uno", match: "anoche" }]);
  const chapter = await server.get(`/chapters/${passages[0].chapterId}`);
  expect(chapter.document.blocks[0].id).toBe(passages[0].blockId);
});
