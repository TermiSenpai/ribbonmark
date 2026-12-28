import { type Block, CONTENT_VERSION, usualReading } from "@app/content";
import { type PDFiumDocument, PDFiumLibrary, type PDFiumPage } from "@hyzyla/pdfium";
import type { ImportedChapter, ImportedWork } from "./imported.ts";
import { guessLanguage } from "./language.ts";
import { ImportRefusal } from "./refusal.ts";
import { titleFromFile } from "./text.ts";

/** A page as it is seen: red, green, blue and opacity of every point. */
export type PagePicture = { width: number; height: number; data: Uint8Array };
/**
 * Keeps the picture of a page, and knows the part of the file that is read, from 0 to 1. There can be hundreds
 * of them: they are never all in memory.
 */
export type KeepPage = (path: string, page: PagePicture, part: number) => Promise<void>;

/** Points of the short side of a page. */
const SHORT_SIDE = 1600;
/** The formats of pictures do not go much further. */
const LONGEST_SIDE = 16_000;
/** The library holds the whole file, and more than this does not fit next to its pages. */
const MAX_BYTES = 1024 ** 3;
/** With fewer words on its pages it is told by its drawings. */
const NOVEL_WORDS = 60;

/** Every page stays as it is, as a picture, and keeps its text to be found and heard. */
export async function readPdf(data: Uint8Array, name: string, keep: KeepPage): Promise<ImportedWork> {
  if (data.length > MAX_BYTES) throw new ImportRefusal("import.tooLarge");
  const library = await PDFiumLibrary.init();
  try {
    const document = await library.loadDocument(data).catch((error: unknown) => {
      const isProtected = error instanceof Error && /password|security/i.test(error.message);
      throw new ImportRefusal(isProtected ? "import.protected" : "import.damaged", error);
    });
    try {
      return await readDocument(document, name, keep);
    } finally {
      document.destroy();
    }
  } finally {
    library.destroy();
  }
}

async function readDocument(document: PDFiumDocument, name: string, keep: KeepPage): Promise<ImportedWork> {
  const count = document.getPageCount();
  if (count === 0) throw new ImportRefusal("import.nothing");
  const starts = chapterStarts(readOutline(document), count);
  const chapters: ImportedChapter[] = [];
  const texts: string[] = [];
  for (let index = 0; index < count; index++) {
    const src = `pages/${index + 1}.webp`;
    const text = await readPage(document, index, (page) => keep(src, page, (index + 1) / count));
    texts.push(text);
    const title = starts.get(index);
    if (title !== undefined || index === 0) {
      chapters.push({
        title: title ?? null,
        document: { version: CONTENT_VERSION, blocks: [], footnotes: [] },
      });
    }
    const block: Block = {
      id: `p${index + 1}`,
      type: "media",
      media: { kind: "image", src, alt: "", ...(text ? { text } : {}) },
    };
    chapters.at(-1)!.document.blocks.push(block);
  }

  const whole = texts.join("\n");
  const words = whole.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
  const isNovel = words / count >= NOVEL_WORDS;
  const kind = isNovel ? "novel" : "comic";
  const authors = (document.getMetaText("Author") ?? "")
    .split(/[;&]/)
    .map((author) => author.trim())
    .filter(Boolean);
  const language = guessLanguage(whole);
  return {
    format: "pdf",
    work: {
      title: ownTitle(document.getMetaText("Title")) ?? titleFromFile(name),
      kind,
      ...usualReading(kind),
      ...(isNovel ? { readingProfile: "fixed" } : {}),
      ...(authors.length > 0 ? { authors } : {}),
      ...(language ? { language } : {}),
    },
    cover: "pages/1.webp",
    chapters,
    warnings: [],
    embedded: new Map(),
  };
}

/** Its picture is kept, and its text returned. */
async function readPage(document: PDFiumDocument, index: number, keep: (page: PagePicture) => Promise<void>) {
  let page: PDFiumPage | undefined;
  try {
    page = document.getPage(index);
    const { originalWidth: width, originalHeight: height } = page.getOriginalSize();
    if (!(width > 0 && height > 0)) throw new ImportRefusal("import.damaged");
    const scale = Math.min(SHORT_SIDE / Math.min(width, height), LONGEST_SIDE / Math.max(width, height));
    await keep(await page.render({ scale, render: "bitmap" }));
    return joinLines(page.getText());
  } finally {
    page?.close();
  }
}

/** Lines are cut to fit the page, sometimes in the middle of a word. The library marks some of those places. */
const joinLines = (text: string) =>
  text
    .replace(/(\p{L})(?:[\u00ad\ufffe]\s*|-\s*[\r\n]+\s*)(?=(\p{Lu})?)/gu, (_, letter, capital) =>
      capital ? `${letter}-` : letter,
    )
    .replace(/[\s\p{Cc}\u00ad\ufffe]+/gu, " ")
    .trim();

/** Many programs write there the name of the file, or nothing with sense. */
function ownTitle(title: string | null): string | undefined {
  const own = title?.trim();
  const isMade = !own || /^(?:microsoft \w+ - |untitled|sin t[ií]tulo|document\d*$)|\.[a-z]{2,5}$/i.test(own);
  return isMade ? undefined : own;
}

type Entry = { title: string; page: number; inside: Entry[] };

/** Page where each chapter begins, with its title. */
function chapterStarts(outline: Entry[], count: number): Map<number, string> {
  let entries = outline;
  // Everything can be under the title of the book.
  while (entries.length === 1 && entries[0]!.inside.length > 0) entries = entries[0]!.inside;
  const starts = new Map<number, string>();
  let last = -1;
  for (const { title, page } of entries) {
    if (page <= last || page >= count || !title) continue;
    starts.set(page, title);
    last = page;
  }
  return starts.size > 1 ? starts : new Map();
}

/** What the library uses inside. It knows how to read the table of contents, but does not offer it. */
type Inside = {
  documentIdx: number;
  module: {
    HEAPU8: Uint8Array;
    wasmExports: { malloc(size: number): number; free(place: number): void };
    _FPDFBookmark_GetFirstChild(document: number, bookmark: number): number;
    _FPDFBookmark_GetNextSibling(document: number, bookmark: number): number;
    _FPDFBookmark_GetTitle(bookmark: number, place: number, size: number): number;
    _FPDFBookmark_GetDest(document: number, bookmark: number): number;
    _FPDFDest_GetDestPageIndex(document: number, destination: number): number;
  };
};

/** A file made to do harm can go round in circles. */
const MAX_ENTRIES = 5000;
const MAX_DEPTH = 4;

function readOutline(document: PDFiumDocument): Entry[] {
  const { module, documentIdx: id } = document as unknown as Inside;
  let left = MAX_ENTRIES;
  const titleOf = (bookmark: number) => {
    const size = module._FPDFBookmark_GetTitle(bookmark, 0, 0);
    if (size <= 2) return "";
    const place = module.wasmExports.malloc(size);
    try {
      module._FPDFBookmark_GetTitle(bookmark, place, size);
      const text = new TextDecoder("utf-16le").decode(module.HEAPU8.slice(place, place + size - 2));
      return text.replace(/[\s\p{Cc}]+/gu, " ").trim();
    } finally {
      module.wasmExports.free(place);
    }
  };
  const read = (parent: number, depth: number): Entry[] => {
    const entries: Entry[] = [];
    if (depth === MAX_DEPTH) return entries;
    let bookmark = module._FPDFBookmark_GetFirstChild(id, parent);
    while (bookmark && left-- > 0) {
      const destination = module._FPDFBookmark_GetDest(id, bookmark);
      const page = destination ? module._FPDFDest_GetDestPageIndex(id, destination) : -1;
      entries.push({ title: titleOf(bookmark), page, inside: read(bookmark, depth + 1) });
      bookmark = module._FPDFBookmark_GetNextSibling(id, bookmark);
    }
    return entries;
  };
  return read(0, 0);
}
