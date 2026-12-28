import {
  type Block,
  blockText,
  CONTENT_VERSION,
  type ContentDocument,
  type Footnote,
  type Inline,
  type ReadingProfile,
} from "@app/content";
import { folded } from "./html/page.ts";
import type { ImportedChapter } from "./imported.ts";

const MAX_TITLE = 120;

const units = `un uno una primero primera dos segundo segunda tres tercero tercera cuatro cuarto cuarta cinco quinto quinta
  seis sexto sexta siete séptimo séptima ocho octavo octava nueve noveno novena diez décimo décima once undécimo doce
  duodécimo trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés
  veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve treinta cuarenta cincuenta sesenta setenta
  ochenta noventa cien ciento final último última
  one first two second three third four fourth five fifth six sixth seven seventh eight eighth nine ninth ten tenth
  eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy
  eighty ninety hundred last`;
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase();
const words = plain(units).split(/\s+/).join("|");

const NUMBER = `(?:\\d{1,4}(?:[.,]\\d{1,2})?|[ivxlcdm]{1,9}|(?:${words})(?:(?:\\s+y\\s+|\\s+|-)(?:${words}))?)`;
/** After the number comes nothing, or a sign, or the title. */
const REST = "(?:\\s*[.:)\\-–—]+\\s*.*|\\s+.*)?";

const chapterWord = `(?:capitulo|capitol|chapter|chapitre|capitolo|kapitel|cap|ch|parte|part|libro|book|acto|act|episodio|episode|escena|jornada)`;
const NUMBERED = new RegExp(`^${chapterWord}\\.?\\s*${NUMBER}(?:\\s*[.:)\\-–—]+\\s*.*|\\s+.*)?$`);
const ORIENTAL = /^第\s*[\d零〇一二三四五六七八九十百千]+\s*[章話话回節节]/;
const NAMED =
  /^(?:prologo|epilogo|prefacio|introduccion|interludio|intermedio|posfacio|prologue|epilogue|preface|foreword|introduction|interlude|afterword)(?:\s*[.:\-–—]+\s*.*|\s+(?:\d+|[ivx]+))?$/;

type Line = { index: number; text: string };

/** Paragraphs and headings that are short enough to be a title. */
const linesOf = (blocks: readonly Block[]): Line[] =>
  blocks.flatMap((block, index) => {
    if (block.type !== "paragraph" && block.type !== "heading") return [];
    const text = folded(blockText(block));
    return text && text.length <= MAX_TITLE ? [{ index, text }] : [];
  });

/** A sentence can start with "Capítulo 3" too, but it goes on and ends like one. */
const isSentence = (text: string) => text.length > 50 && /[.!?…,;]$/.test(text);

/** Where the chapters start in a text that has them one after another. Empty when there are none. */
export function findChapters(blocks: readonly Block[]): number[] {
  const lines = linesOf(blocks);
  const named = lines.filter(({ text }) => {
    const name = plain(text);
    return (NUMBERED.test(name) || ORIENTAL.test(text) || NAMED.test(name)) && !isSentence(text);
  });
  if (named.length > 1) return named.map(({ index }) => index);

  for (const level of [2, 3, 4]) {
    const headings = blocks.flatMap((block, index) =>
      block.type === "heading" && block.level === level ? [index] : [],
    );
    if (headings.length > 1) return headings;
  }
  const counted = sequence(lines, (text) => Number(/^(\d{1,4})\s*[.\-–—]*$/.exec(text)?.[1] ?? 0));
  if (counted.length > 2) return counted;
  const roman = sequence(lines, (text) => romanValue(/^([ivxlc]{1,8})\s*[.\-–—]*$/i.exec(text)?.[1] ?? ""));
  return roman.length > 2 ? roman : named.map(({ index }) => index);
}

/** Lines that only have a number are chapters when they count from one. */
function sequence(lines: readonly Line[], numberOf: (text: string) => number): number[] {
  const found: number[] = [];
  for (const { index, text } of lines) if (numberOf(text) === found.length + 1) found.push(index);
  return found;
}

function romanValue(text: string): number {
  const values: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };
  const digits = [...text.toLowerCase()].map((letter) => values[letter]!);
  return digits.reduce(
    (total, value, index) => total + (value < (digits[index + 1] ?? 0) ? -value : value),
    0,
  );
}

/** Text with `{number}` and `{title}`, never an expression: whoever imports writes what they see in the file. */
function patternExpression(pattern: string): RegExp | null {
  const source = plain(folded(pattern))
    .split(/(\{number\}|\{title\})/)
    .map((part) => {
      if (part === "{number}") return NUMBER;
      if (part === "{title}") return ".+";
      return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
    })
    .join("");
  if (!source) return null;
  const isOpen = pattern.trimEnd().endsWith("{number}");
  return new RegExp(`^${source}${isOpen ? REST : ""}$`);
}

/** Forgets the chapters that there were and looks for the ones that open with the pattern. */
export function splitByPattern(chapters: readonly ImportedChapter[], pattern: string): ImportedChapter[] {
  const { document } = joinChapters(chapters, true);
  const expression = patternExpression(pattern);
  const starts = expression
    ? linesOf(document.blocks)
        .filter(({ text }) => expression.test(plain(text)))
        .map(({ index }) => index)
    : [];
  return splitAt(document, starts);
}

export function splitAt(document: ContentDocument, starts: readonly number[]): ImportedChapter[] {
  const { blocks, footnotes, readingProfile } = document;
  const isShort = (block: Block | undefined): block is Extract<Block, { type: "paragraph" | "heading" }> => {
    if (block?.type !== "paragraph" && block?.type !== "heading") return false;
    const text = folded(blockText(block));
    return text.length > 0 && text.length <= 80 && !/[.!?…:;,»"”]$/.test(text) && !/^[—–\-«"“¿¡]/.test(text);
  };
  const parts = starts.map((start, position) => ({
    title: folded(blockText(blocks[start]!)),
    blocks: blocks.slice(start + 1, starts[position + 1]),
  }));
  // "Capítulo 1" in one line and its name in the next one, when most of the chapters have it like that.
  const bare = parts.filter(({ title }) =>
    new RegExp(`^(?:${chapterWord}\\.?\\s*)?${NUMBER}\\.?$`).test(plain(title)),
  );
  const named = bare.filter(({ blocks: [first, next] }) => next !== undefined && isShort(first));
  if (named.length > 0 && named.length >= bare.length * 0.6) {
    for (const part of named) {
      const [first, ...rest] = part.blocks;
      part.title = `${part.title.replace(/\.$/, "")}: ${folded(blockText(first!))}`;
      part.blocks = rest;
    }
  }
  const titles = new Map<string, number>();
  for (const { title } of parts) titles.set(plain(title), (titles.get(plain(title)) ?? 0) + 1);
  const chapters = parts
    // A list of chapters at the start of the file has all their names and none of their texts.
    .filter((part) => part.blocks.length > 0 || titles.get(plain(part.title)) === 1)
    .map((part) => chapterOf(part.title, part.blocks, footnotes, readingProfile));
  const front = blocks.slice(0, starts[0] ?? blocks.length);
  return front.length > 0 || chapters.length === 0
    ? [chapterOf(null, front, footnotes, readingProfile), ...chapters]
    : chapters;
}

/** A chapter with only the notes that it calls, and without separators at its ends. */
export function chapterOf(
  title: string | null,
  blocks: readonly Block[],
  footnotes: readonly Footnote[],
  readingProfile?: ReadingProfile,
): ImportedChapter {
  const own = [...blocks];
  while (own[0]?.type === "sceneBreak") own.shift();
  while (own.at(-1)?.type === "sceneBreak") own.pop();
  const called = new Set(JSON.stringify(own).match(/(?<="footnoteId":")[^"]+/g) ?? []);
  return {
    title,
    document: {
      version: CONTENT_VERSION,
      blocks: own,
      footnotes: footnotes.filter((note) => called.has(note.id)),
      ...(readingProfile ? { readingProfile } : {}),
    },
  };
}

/** One chapter with the text of several. The titles of the ones that lose it stay as headings. */
export function joinChapters(chapters: readonly ImportedChapter[], keepsFirstTitle = false): ImportedChapter {
  const blocks: Block[] = [];
  const footnotes: Footnote[] = [];
  const used = new Set<string>();
  chapters.forEach(({ title, document }, index) => {
    const names = new Map<string, string>();
    for (const { id } of document.footnotes) {
      let name = id;
      for (let copy = 2; used.has(name); copy++) name = `${id}-${copy}`;
      used.add(name);
      names.set(id, name);
    }
    if (title && (index > 0 || keepsFirstTitle)) {
      blocks.push({
        id: `title-${index}`,
        type: "heading",
        level: 2,
        content: [{ type: "text", text: title }],
      });
    }
    const renamed = renameIds(document, (id) => `${index}-${id}`, names);
    blocks.push(...renamed.blocks);
    footnotes.push(...renamed.footnotes);
  });
  const [profile, ...others] = new Set(chapters.map(({ document }) => document.readingProfile));
  return {
    title: chapters[0]?.title ?? null,
    document: {
      version: CONTENT_VERSION,
      blocks,
      footnotes,
      ...(profile && others.length === 0 ? { readingProfile: profile } : {}),
    },
  };
}

function renameIds(
  document: ContentDocument,
  idOf: (id: string) => string,
  notes: Map<string, string>,
): ContentDocument {
  const inlines = (content: Inline[]): Inline[] =>
    content.map((inline) =>
      inline.type === "footnoteRef"
        ? { ...inline, footnoteId: notes.get(inline.footnoteId) ?? inline.footnoteId }
        : inline,
    );
  const rename = (block: Block): Block => {
    const id = idOf(block.id);
    switch (block.type) {
      case "paragraph":
      case "heading":
      case "verse":
        return { ...block, id, content: inlines(block.content) };
      case "quote":
      case "callout":
        return { ...block, id, blocks: block.blocks.map(rename) };
      case "list":
        return { ...block, id, items: block.items.map((item) => item.map(rename)) };
      case "table":
        return {
          ...block,
          id,
          header: block.header.map(inlines),
          rows: block.rows.map((row) => row.map(inlines)),
        };
      default:
        return { ...block, id };
    }
  };
  return {
    version: document.version,
    blocks: document.blocks.map(rename),
    footnotes: document.footnotes.map((note) => ({
      id: notes.get(note.id) ?? note.id,
      blocks: note.blocks.map(rename),
    })),
  };
}
