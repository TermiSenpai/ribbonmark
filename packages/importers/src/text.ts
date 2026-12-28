import { type Block, CONTENT_VERSION, type Inline } from "@app/content";
import { analyse } from "chardet";
import { isSceneBreak } from "./html/reader.ts";
import type { ImportedWork } from "./imported.ts";
import { guessLanguage } from "./language.ts";
import { ImportRefusal } from "./refusal.ts";
import { findChapters, splitAt } from "./split.ts";

/** A text without any format: its paragraphs, scenes and chapters are only told by its lines. */
export function readText(data: Buffer, fileName: string): ImportedWork {
  const text = decode(data);
  let nextId = 0;
  const blocks = paragraphsOf(text).map(
    (paragraph): Block =>
      paragraph === null
        ? { id: `p${nextId++}`, type: "sceneBreak" }
        : { id: `p${nextId++}`, type: "paragraph", content: withItalics(paragraph) },
  );
  if (blocks.length === 0) throw new ImportRefusal("import.nothing");
  const language = guessLanguage(text);
  return {
    format: "text",
    work: { title: titleFromFile(fileName), ...(language ? { language } : {}) },
    cover: null,
    chapters: splitAt({ version: CONTENT_VERSION, blocks, footnotes: [] }, findChapters(blocks)),
    warnings: [],
    embedded: new Map(),
  };
}

/** Without the signs that take the place of the spaces, or the capital letter, in the names of files. */
export function titleFromFile(path: string, isNumbered = false): string {
  const own = path
    .split("/")
    .at(-1)!
    .replace(/\.[a-z0-9]{1,8}$/i, "")
    .trim();
  const name = isNumbered ? own.replace(/^\d+(?:\.\d+)?[-_ .]*/, "") : own;
  const title = (/\s/.test(name) ? name.replace(/_+/g, " ") : name.replace(/[-_]+/g, " ")).trim();
  return title === title.toLowerCase() ? title.charAt(0).toUpperCase() + title.slice(1) : title;
}

export function decode(data: Buffer): string {
  const [first, second] = data;
  if (first === 0xff && second === 0xfe) return new TextDecoder("utf-16le").decode(data);
  if (first === 0xfe && second === 0xff) return new TextDecoder("utf-16be").decode(data);
  let text: string | undefined;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    // The older a file is, the more likely that it was written with the letters of one region.
    for (const { name } of analyse(data.subarray(0, 200_000))) {
      try {
        // Windows has every sign of ISO-8859-1, and the quotes and dashes that novels need.
        text = new TextDecoder(name === "ISO-8859-1" ? "windows-1252" : name).decode(data);
        break;
      } catch {
        // One that cannot be read here. The next one is almost as likely.
      }
    }
  }
  const controls = text?.slice(0, 20_000).match(/[^\P{Cc}\t-\r]|\ufffd/gu)?.length ?? 0;
  if (text === undefined || controls > Math.min(text.length, 20_000) * 0.01)
    throw new ImportRefusal("import.damaged");
  return text;
}

/** Paragraphs, and null where the scene changes. */
function paragraphsOf(text: string): (string | null)[] {
  const lines = text
    .replace(/\r\n?|\u2028|\u2029/g, "\n")
    .replace(/\f/g, "\n")
    .split("\n");
  const groups: { lines: string[]; space: number }[] = [];
  let space = 0;
  for (const line of lines) {
    if (line.trim() === "") {
      space++;
      continue;
    }
    if (space > 0 || groups.length === 0) groups.push({ lines: [], space });
    groups.at(-1)!.lines.push(line.replaceAll("\t", "    ").trimEnd());
    space = 0;
  }
  const isCut = areLinesCut(groups.map((group) => group.lines));
  const usual = mostCommon(groups.slice(1).map((group) => group.space));

  return groups.flatMap(({ lines: own, space: before }, index) => {
    const paragraphs = isCut ? joinedLines(own) : own.map((line) => line.trim());
    const shown = paragraphs.map((paragraph) => (isSceneBreak(paragraph) ? null : paragraph));
    return index > 0 && before > usual ? [null, ...shown] : shown;
  });
}

const widthOf = (lines: string[]) => {
  const lengths = lines.map((line) => line.length).sort((a, b) => a - b);
  return lengths[Math.floor(lengths.length * 0.9)] ?? 0;
};

/** Lines cut to fit an old screen are all about as long, except for the last one of each paragraph. */
function areLinesCut(groups: string[][]): boolean {
  const all = groups.flat();
  const width = widthOf(all);
  if (width < 40 || width > 110 || all.some((line) => line.length > width * 1.5 + 10)) return false;
  const inside = groups.flatMap((lines) => lines.slice(0, -1));
  return inside.length > 2 && inside.filter((line) => line.length > width * 0.7).length > inside.length * 0.6;
}

function joinedLines(lines: string[]): string[] {
  const width = widthOf(lines);
  const indents = lines.map((line) => line.length - line.trimStart().length);
  const least = Math.min(...indents);
  const isIndented = indents.some((indent) => indent > least);
  const paragraphs: string[] = [];
  lines.forEach((line, index) => {
    const previous = lines[index - 1];
    const starts =
      previous === undefined ||
      (isIndented ? indents[index]! > least : previous.length < width * 0.6 && /[.!?…»"”:]$/.test(previous));
    if (starts) paragraphs.push(line.trim());
    else {
      const start = paragraphs.pop()!;
      paragraphs.push(`${start} ${line.trim()}`);
    }
  });
  return paragraphs;
}

function mostCommon(values: number[]): number {
  const counts = new Map<number, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1;
}

/** Texts without format write _like this_ what goes in italics. */
function withItalics(paragraph: string): Inline[] {
  const parts = paragraph.split(/(?<![\p{L}\p{N}_])_(?=\S)([^_]{1,400}?)(?<=\S)_(?![\p{L}\p{N}_])/u);
  return parts.flatMap((text, index): Inline[] =>
    text ? [{ type: "text", text, ...(index % 2 === 1 ? { marks: [{ type: "italic" }] } : {}) }] : [],
  );
}
