import { type Block, blockText, type ReadingProfile, usualReading } from "@app/content";
import { Notes } from "../html/notes.ts";
import { folded, Page, textOf } from "../html/page.ts";
import { HtmlReader, type ReadPage } from "../html/reader.ts";
import { StyleSheet } from "../html/styles.ts";
import type { FileTree, ImportedWork } from "../imported.ts";
import { isRemote } from "../media-path.ts";
import { ImportRefusal } from "../refusal.ts";
import { chapterOf } from "../split.ts";
import type { ImportWarning } from "../warnings.ts";
import { type ContentsEntry, readContents } from "./contents.ts";
import { readPackage } from "./package.ts";

/** Fewer words than this on average, and what the contents list are sections and not chapters. */
const CHAPTER_WORDS = 300;

type Draft = { title: string | null; blocks: Block[]; readingProfile?: ReadingProfile | undefined };

export async function readEpub(files: FileTree): Promise<ImportedWork> {
  const book = await readPackage(files);
  const pages = await Promise.all(
    [...new Set(book.spine)]
      .filter((item) => item !== book.navigation)
      .map(async ({ path }) => new Page((await files.read(path)).toString("utf8"), path)),
  );
  const language = book.metadata.language ?? pages.find((page) => page.language)?.language ?? "";
  const embedded = new Map<string, Buffer>();
  const notes = new Notes(pages);
  const reader = new HtmlReader({
    files: {
      has: (path) => files.has(path),
      embed(extension, data) {
        const name = `embedded/${embedded.size + 1}.${extension}`;
        embedded.set(name, data);
        return name;
      },
    },
    styles: await readStyles(files, pages),
    notes,
    language,
  });

  const known = new Set(pages.map((page) => page.path));
  const entries = (await readContents(files, book)).filter((entry) => known.has(entry.path));
  const all: { page: Page; read: ReadPage }[] = [];
  for (const page of pages) {
    if (isContentsPage(page)) continue;
    const wanted = entries.flatMap(({ path, fragment }) =>
      path === page.path && fragment ? [fragment] : [],
    );
    const read = reader.read(page, new Set(wanted));
    const isOnlyNotes =
      notes.isEmptied(page) &&
      !page.links.some((link) => notes.calledBy(link)) &&
      read.blocks.every((block) => block.type === "heading");
    if (!isOnlyNotes) all.push({ page, read });
  }

  // In a book of drawings the cover is one more page. In any other it is already seen in the library.
  const drawn = all.filter(({ read }) => isDrawing(read.blocks)).length;
  const isDrawn = all.length > 1 && drawn >= all.length * DRAWN_PAGES;
  const parts =
    isDrawn && book.isFixed
      ? all.filter(({ read }) => read.blocks.length > 0)
      : all.filter(({ read }) => !isOnlyCover(read.blocks, book.cover));
  // Some list every page, and that is not a chapter.
  const areChapters = entries.length > 0 && !(isDrawn && entries.length > Math.max(1, parts.length / 2));
  const drafts = areChapters
    ? byContents(parts, entries)
    : isDrawn
      ? [{ title: null, blocks: parts.flatMap(({ read }) => read.blocks) }]
      : byPage(parts);
  const chapters = withPartTitles(drafts).map(({ title, blocks, readingProfile }) =>
    chapterOf(title, blocks, reader.footnotes, readingProfile),
  );
  if (chapters.length === 0) throw new ImportRefusal("import.nothing");
  const warnings: ImportWarning[] = [...reader.warnings];
  if (book.isFixed && !isDrawn) warnings.push({ code: "epub.fixedLayout" });
  const work = isDrawn ? { ...drawnWork(book.isRightToLeft), ...book.metadata } : book.metadata;
  return { format: "epub", work, cover: book.cover, chapters, warnings, embedded };
}

/** Part of the pages that are only a picture when the whole book is one of drawings. */
const DRAWN_PAGES = 0.8;
const isDrawing = (blocks: readonly Block[]) =>
  blocks.length > 0 && blocks.every(({ type }) => type === "media" || type === "gallery");

function drawnWork(isRightToLeft: boolean) {
  const kind = isRightToLeft ? "manga" : "comic";
  return { kind, ...usualReading(kind) } as const;
}

async function readStyles(files: FileTree, pages: readonly Page[]): Promise<StyleSheet> {
  const styles = new StyleSheet();
  for (const path of new Set(pages.flatMap((page) => page.stylesheets))) {
    if (files.has(path)) styles.add((await files.read(path)).toString("utf8"));
  }
  for (const css of new Set(pages.flatMap((page) => page.css))) styles.add(css);
  return styles;
}

/** The contents written as one more page say nothing that the app does not say. */
function isContentsPage(page: Page): boolean {
  const links = page.links.filter(({ attribs: { href = "" } }) => !isRemote(href) && !href.startsWith("#"));
  if (links.length < 5) return false;
  const linked = links.reduce((sum, link) => sum + folded(textOf(link)).length, 0);
  return linked > folded(textOf(page.root)).length * 0.7;
}

const isOnlyCover = (blocks: readonly Block[], cover: string | null) =>
  blocks.every((block) => block.type === "media" && block.media.src.toLowerCase() === cover?.toLowerCase());

function byPage(parts: { page: Page; read: ReadPage }[]): Draft[] {
  const names = parts.map(({ page }) => page.title);
  return parts.map(({ page, read }) => {
    const [first, ...rest] = read.blocks;
    const { readingProfile } = page;
    if (first?.type === "heading") return { title: line(first), blocks: rest, readingProfile };
    // The title of the page is usually the one of the book, repeated in all of them.
    const isOwn =
      page.title !== null && names.filter((name) => name === page.title).length === 1 && names.length > 1;
    return { title: isOwn && names.every(Boolean) ? page.title : null, blocks: read.blocks, readingProfile };
  });
}

function byContents(parts: { page: Page; read: ReadPage }[], entries: ContentsEntry[]): Draft[] {
  const words = parts.reduce(
    (sum, { read }) =>
      sum + read.blocks.reduce((total, block) => total + blockText(block).split(/\s+/).length, 0),
    0,
  );
  const starts = new Set<ContentsEntry>();
  for (const { page } of parts) {
    const own = entries.find((entry) => entry.path === page.path);
    if (own) starts.add(own);
  }
  // Those that lead inside a page can be chapters or only the sections of one.
  const inside = entries.filter((entry) => !starts.has(entry));
  for (const depth of [...new Set(inside.map((entry) => entry.depth))].sort((a, b) => a - b)) {
    const added = inside.filter((entry) => entry.depth === depth);
    if (words / (starts.size + added.length) < CHAPTER_WORDS) break;
    for (const entry of added) starts.add(entry);
  }

  const drafts: Draft[] = [];
  let isFront = true;
  for (const { page, read } of parts) {
    const cuts = entries
      .filter((entry) => entry.path === page.path && starts.has(entry))
      .map((entry) => ({ entry, at: entry.fragment ? (read.anchors.get(entry.fragment) ?? 0) : 0 }))
      .sort((a, b) => a.at - b.at);
    const before = read.blocks.slice(0, cuts[0]?.at ?? read.blocks.length);
    if (before.length > 0) {
      const last = drafts.at(-1);
      const [first, ...rest] = before;
      // A dedication or a quote, which the contents do not name.
      if (!last || (isFront && first?.type === "heading")) {
        drafts.push(
          first?.type === "heading" ? { title: line(first), blocks: rest } : { title: null, blocks: before },
        );
      } else last.blocks.push(...before);
    }
    cuts.forEach(({ entry, at }, index) => {
      isFront = false;
      const blocks = read.blocks.slice(at, cuts[index + 1]?.at);
      const { readingProfile } = page;
      drafts.push({ title: entry.title, blocks: withoutTitle(blocks, entry.title), readingProfile });
    });
  }
  return drafts;
}

const line = (block: Block) => folded(blockText(block)) || null;
const comparable = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** The headings that open a chapter say again what is already its title. */
function withoutTitle(blocks: Block[], title: string): Block[] {
  const name = comparable(title);
  let start = 0;
  for (const block of blocks) {
    const text = comparable(blockText(block));
    const isTitle =
      block.type === "heading"
        ? text !== "" && name.includes(text)
        : block.type === "paragraph" && text === name;
    if (!isTitle) break;
    start++;
  }
  return blocks.slice(start);
}

/** The page that only says "Part one" becomes a heading of the chapter that it opens. */
function withPartTitles(drafts: Draft[]): Draft[] {
  const result: Draft[] = [];
  let pending: Block[] = [];
  drafts.forEach((draft, index) => {
    const { title, blocks } = draft;
    const isPart = index < drafts.length - 1 && blocks.every((block) => block.type === "heading");
    if (isPart) {
      if (title) pending.push(partHeading(title, index));
      pending.push(...blocks);
      return;
    }
    result.push({ ...draft, blocks: [...pending, ...blocks] });
    pending = [];
  });
  return result.filter(({ title, blocks }) => title !== null || blocks.length > 0);
}

const partHeading = (text: string, index: number): Block => ({
  id: `part-${index}`,
  type: "heading",
  level: 2,
  content: [{ type: "text", text }],
});
