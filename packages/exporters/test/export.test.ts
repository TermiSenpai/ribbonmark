import { type Block, type ContentDocument, documentMedia, type Media } from "@app/content";
import { type FileTree, readTree } from "@app/importers";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { arbitraryDocument } from "../../content/test/arbitrary.ts";
import { type ExportedFile, type ExportedWork, type ExportFormat, exportWork } from "../src/index.ts";
import { tidy } from "./tidy.ts";

const mimes = { image: "image/png", video: "video/mp4", audio: "audio/mpeg" };

const work = (...documents: ContentDocument[]): ExportedWork => ({
  id: "0b5a6a3e-52b8-4c5b-9d0c-1f3f2b0c9f11",
  updatedAt: new Date("2026-12-28T10:00:00Z"),
  data: {
    title: "El faro & la mar",
    originalTitle: "The Lighthouse",
    authors: ["Nora <Vidal>", "Luis"],
    language: "es",
    kind: "light-novel",
    readingProfile: "flow",
    readingDirection: "rtl",
    status: "completed",
    synopsis: 'Una luz.\n\nOtra "luz".',
    genres: ["Misterio"],
    tags: ["mar"],
    contentWarnings: [],
    series: "Costa",
    seriesNumber: 1.5,
    year: 2020,
    ageRating: "12",
  },
  cover: "c0",
  chapters: documents.map((document, index) => ({
    number: String(index + 1),
    title: index === 0 ? "Uno: «la» <luz>" : null,
    document,
  })),
  assets: new Map(
    [
      { id: "c0", mime: "image/jpeg" },
      { id: "p0", mime: "image/webp" },
      { id: "w0", mime: "text/vtt; charset=utf-8" },
      ...documents.flatMap(documentMedia).map(({ src, kind }) => ({ id: src, mime: mimes[kind] })),
    ].map((asset) => [asset.id, asset]),
  ),
});

const asTree = (files: ExportedFile[]): FileTree => {
  const known = new Map(files.map((file) => [file.path, file]));
  expect(known.size).toBe(files.length);
  return {
    paths: [...known.keys()],
    has: (path) => known.has(path),
    read: async (path) => {
      const file = known.get(path)!;
      return Buffer.from("text" in file ? file.text : "");
    },
  };
};
const roundTrip = async (source: ExportedWork, format: ExportFormat) => {
  const files = exportWork(source, format);
  const [unit, ...others] = await readTree(asTree(files), "x.zip");
  expect(others).toEqual([]);
  if (!unit || "error" in unit) throw new Error(unit?.error);
  const assets = new Map(files.flatMap((file) => ("asset" in file ? [[file.path, file.asset]] : [])));
  return { ...unit.work, idOf: (path: string) => assets.get(path) };
};

const video: Media = { kind: "video", src: "v0", alt: "Olas", caption: "Mar", poster: "p0", captions: "w0" };
const paragraph = (text: string): Block => ({
  id: text,
  type: "paragraph",
  content: [{ type: "text", text }],
});
const doc = (...blocks: Block[]): ContentDocument => ({ version: 1, blocks, footnotes: [] });

test.each(["markdown", "epub", "package"] as const)(
  "a work goes out to %s and comes back",
  async (format) => {
    const source = work(
      doc(
        paragraph("Hola"),
        { id: "b", type: "media", media: video },
        {
          id: "c",
          type: "media",
          media: { kind: "image", src: "i0", alt: "Faro", credit: "Ana", spoiler: true },
        },
      ),
      doc(paragraph("Adiós"), {
        id: "d",
        type: "media",
        media: { kind: "image", src: "i0", alt: "Otra vez" },
      }),
    );
    const { work: data, chapters, cover, idOf, warnings } = await roundTrip(source, format);
    expect(warnings).toEqual([]);
    expect(data).toMatchObject(source.data);
    expect(idOf(cover!)).toBe("c0");
    expect(chapters.map(({ title }) => title)).toEqual([
      "Uno: «la» <luz>",
      format === "epub" ? "Capítulo 2" : null,
    ]);
    const media = chapters.flatMap(({ document }) => documentMedia(document));
    expect(media).toMatchObject([
      { kind: "video", alt: "Olas", caption: "Mar" },
      { kind: "image", alt: "Faro", credit: "Ana", spoiler: true },
      { kind: "image", alt: "Otra vez" },
    ]);
    const [first] = media;
    if (first?.kind !== "video") throw new Error();
    expect([first.src, first.poster, first.captions].map((path) => idOf(path!))).toEqual(["v0", "p0", "w0"]);
    expect(media.map(({ src }) => idOf(src))).toEqual(["v0", "i0", "i0"]);
  },
);

test("a full copy keeps the ids of the blocks", async () => {
  const { chapters } = await roundTrip(work(doc(paragraph("Hola"))), "package");
  expect(chapters[0]!.document.blocks[0]!.id).toBe("Hola");
});

/** Separators at the ends, empty items and notes that nobody calls say nothing in a book. */
function asBook(document: ContentDocument): ContentDocument {
  const clean = (blocks: readonly Block[]): Block[] =>
    blocks.flatMap((block): Block[] => {
      switch (block.type) {
        case "quote":
        case "callout": {
          const inner = clean(block.blocks);
          const isTitled = block.type === "callout" && block.title?.trim();
          return inner.length > 0 || isTitled ? [{ ...block, blocks: inner }] : [];
        }
        case "list": {
          const items = block.items.map(clean).filter((item) => item.length > 0);
          return items.length > 0 ? [{ ...block, items }] : [];
        }
        case "paragraph":
        case "heading":
        case "verse":
          return tidy(doc({ ...block, type: "paragraph" })).blocks.length > 0 ? [block] : [];
        default:
          return [block];
      }
    });
  const blocks = clean(document.blocks).filter(
    (block, index, all) =>
      block.type !== "sceneBreak" || (index > 0 && all[index - 1]!.type !== "sceneBreak"),
  );
  while (blocks[0]?.type === "sceneBreak") blocks.shift();
  while (blocks.at(-1)?.type === "sceneBreak") blocks.pop();
  const called = JSON.stringify(blocks);
  return {
    ...document,
    blocks,
    footnotes: document.footnotes
      .filter((note) => called.includes(`"footnoteId":"${note.id}"`))
      .map((note) => ({ ...note, blocks: clean(note.blocks) })),
  };
}

type Piece = { text: string; marks: string } | string;

/** A page folds its spaces, also between two texts with different marks. */
function folded(content: Piece[]): Piece[] {
  const result: Piece[] = [];
  for (const piece of content) {
    const last = result.at(-1);
    if (typeof piece === "string") {
      if (piece === "break" && typeof last === "object") last.text = last.text.trimEnd();
      if (typeof last === "object" && last.text === "") result.pop();
      result.push(piece);
      continue;
    }
    const isOpen =
      last === undefined || last === "break" || (typeof last === "object" && last.text.endsWith(" "));
    const text = piece.text.replace(/ +/g, " ").replace(isOpen ? /^ / : /^$/, "");
    if (!text) continue;
    if (typeof last === "object" && last.marks === piece.marks) last.text += text;
    else result.push({ ...piece, text });
  }
  for (let last = result.at(-1); last !== undefined; last = result.at(-1)) {
    if (typeof last === "object") last.text = last.text.trimEnd();
    if (last === "break" || (typeof last === "object" && last.text === "")) result.pop();
    else break;
  }
  for (let [first] = result; first !== undefined; [first] = result) {
    if (typeof first === "object") first.text = first.text.trimStart();
    if (first === "break" || (typeof first === "object" && first.text === "")) result.shift();
    else break;
  }
  return result;
}

const comparable = (document: ContentDocument) => {
  const isContent = (value: unknown): value is Piece[] =>
    Array.isArray(value) &&
    value.every((item) => typeof item === "string" || (typeof item === "object" && item && "marks" in item));
  const fold = (value: unknown): unknown => {
    if (isContent(value)) return folded(value);
    if (Array.isArray(value)) return value.map(fold);
    if (typeof value !== "object" || value === null) return value;
    const entries = Object.entries(value).filter(([key]) => key !== "src");
    return Object.fromEntries(entries.map(([key, own]) => [key, key === "raw" ? own : fold(own)]));
  };
  const { blocks, footnotes, readingProfile } = tidy(document);
  return {
    readingProfile,
    blocks: fold(blocks),
    // They come in the order in which they are called.
    footnotes: fold([...footnotes].sort((a, b) => a.id.localeCompare(b.id))),
  };
};

test("any document comes back the same from an EPUB", async () => {
  await fc.assert(
    fc.asyncProperty(arbitraryDocument, async (document) => {
      const source = work(document);
      const { chapters } = await roundTrip(source, "epub");
      const page = exportWork(source, "epub").find((file) => file.path.endsWith("0001.xhtml"));
      const seen = JSON.stringify(page);
      const [got] = chapters;
      expect(got?.title, seen).toBe("Uno: «la» <luz>");
      expect(comparable(got!.document), seen).toEqual(comparable(asBook(document)));
    }),
    { numRuns: Number(process.env.RUNS ?? 250) },
  );
});

test("an EPUB has what readers of books ask for", () => {
  const files = exportWork(work(doc(paragraph("Hola\u0007")), doc(paragraph("b"))), "epub");
  expect(files[0]).toEqual({ path: "mimetype", text: "application/epub+zip" });
  const text = (path: string) => {
    const file = files.find((item) => item.path === path);
    return file && "text" in file ? file.text : "";
  };
  const book = text("OEBPS/package.opf");
  expect(book).toContain("<dc:title>El faro &amp; la mar</dc:title>");
  expect(book).toContain("urn:uuid:0b5a6a3e-52b8-4c5b-9d0c-1f3f2b0c9f11");
  expect(book).toContain('<meta property="dcterms:modified">2026-12-28T10:00:00Z</meta>');
  expect(book).toContain('properties="cover-image"');
  expect(text("OEBPS/nav.xhtml")).toContain('<a href="text/0002.xhtml">Capítulo 2</a>');
  expect(text("OEBPS/toc.ncx")).toContain('src="text/0001.xhtml"');
  expect(text("OEBPS/text/0001.xhtml")).toContain("<p>Hola</p>");
  for (const file of files) {
    if ("text" in file && /\.(?:xhtml|opf|ncx|xml)$/.test(file.path)) expect(file.text).toMatch(/^<\?xml/);
  }
});

test("a comic comes back from its CBZ with its pages, its chapters and its cover", async () => {
  const page = (src: string): Block => ({ id: src, type: "media", media: { kind: "image", src, alt: "" } });
  const source = work(doc(page("i1"), page("i2")), doc({ id: "g", type: "gallery", items: [] }, page("i3")));
  source.chapters[1]!.title = "Dos";
  source.data = { ...source.data, kind: "manga", readingProfile: "paged", readingDirection: "rtl" };
  const { work: data, cover, chapters, idOf } = await roundTrip(source, "cbz");
  const { title, authors, genres, tags, language, kind, readingDirection, synopsis, year, ageRating } =
    source.data;
  expect(data).toEqual({
    ...{ title, authors, genres, tags, language, kind, readingDirection, year, ageRating },
    readingProfile: "paged",
    synopsis: synopsis.replace(/\s+/g, " "),
  });
  expect(idOf(cover!)).toBe("c0");
  expect(
    chapters.map((chapter) => [
      chapter.title,
      ...documentMedia(chapter.document).map(({ src }) => idOf(src)),
    ]),
  ).toEqual([
    ["1. Uno: «la» <luz>", "i1", "i2"],
    ["2. Dos", "i3"],
  ]);
});
