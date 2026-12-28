import type { Block, ContentDocument } from "./schema.ts";
import { allBlocks, blockText } from "./text.ts";

/** Below this length two lines look alike by accident, so their neighbours decide. */
const SHORT_TEXT = 25;
const MIN_SIMILARITY = 0.6;
/** Share of a piece that must come from the original to count as split from it or joined into it. */
const MIN_CONTAINMENT = 0.9;
const MAX_ALIGNMENT_CELLS = 250_000;

type Entry = { block: Block; key: string; text: string; words: string[] };

const normalize = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim();

function toEntry(block: Block): Entry {
  const text = normalize(blockText(block));
  const kind = block.type === "callout" ? `callout:${block.kind}` : block.type;
  const media =
    block.type === "media"
      ? block.media.src
      : block.type === "gallery"
        ? block.items.map((item) => item.src).join("|")
        : "";
  return {
    block,
    text,
    key: `${kind}\u0000${media}\u0000${text}`,
    words: text.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [],
  };
}

function sharedWords(a: readonly string[], b: readonly string[]): number {
  const counts = new Map<string, number>();
  for (const word of a) counts.set(word, (counts.get(word) ?? 0) + 1);
  let shared = 0;
  for (const word of b) {
    const left = counts.get(word) ?? 0;
    if (left > 0) {
      shared++;
      counts.set(word, left - 1);
    }
  }
  return shared;
}

/** 0 when two blocks are unrelated; otherwise higher is closer. */
function affinity(before: Entry, after: Entry): number {
  if (before.block.type !== after.block.type) return 0;
  if (before.text.length < SHORT_TEXT || after.text.length < SHORT_TEXT) return 0;
  const shared = sharedWords(before.words, after.words);
  const similarity = (2 * shared) / (before.words.length + after.words.length);
  const containment = shared / Math.min(before.words.length, after.words.length);
  return similarity >= MIN_SIMILARITY || containment >= MIN_CONTAINMENT ? similarity : 0;
}

/**
 * Pairs of indexes, in order, that maximize the total score.
 * Used both for identical blocks (score 1) and for retouched ones (their affinity).
 */
function align(rows: number, columns: number, score: (row: number, column: number) => number) {
  const width = columns + 1;
  const best = new Float64Array((rows + 1) * width);
  const scores = new Float64Array(rows * columns);
  for (let r = rows - 1; r >= 0; r--) {
    for (let c = columns - 1; c >= 0; c--) {
      const value = score(r, c);
      scores[r * columns + c] = value;
      const paired = value > 0 ? value + best[(r + 1) * width + c + 1]! : 0;
      best[r * width + c] = Math.max(paired, best[(r + 1) * width + c]!, best[r * width + c + 1]!);
    }
  }
  const pairs: [number, number][] = [];
  let r = 0;
  let c = 0;
  while (r < rows && c < columns) {
    const value = scores[r * columns + c]!;
    if (value > 0 && best[r * width + c] === value + best[(r + 1) * width + c + 1]!) {
      pairs.push([r++, c++]);
    } else if (best[r * width + c] === best[(r + 1) * width + c]) r++;
    else c++;
  }
  return pairs;
}

/** Ranges left unmatched between two consecutive matches. */
function gaps(matches: readonly number[], beforeLength: number) {
  const result: { before: [number, number]; after: [number, number] }[] = [];
  let beforeStart = 0;
  let afterStart = 0;
  for (let i = 0; i <= matches.length; i++) {
    const match = i === matches.length ? beforeLength : matches[i]!;
    if (match < beforeStart) continue;
    if (match > beforeStart && i > afterStart) {
      result.push({ before: [beforeStart, match], after: [afterStart, i] });
    }
    beforeStart = match + 1;
    afterStart = i + 1;
  }
  return result;
}

/**
 * Gives the blocks of a new version of a chapter the ids they had in the previous one.
 * Reading positions, notes and bookmarks point at those ids, and source files do not carry them.
 */
export function reconcileIds(
  previous: ContentDocument,
  next: ContentDocument,
  createId: () => string,
): ContentDocument {
  const before = allBlocks(previous).map(toEntry);
  const after = allBlocks(next).map(toEntry);
  /** Index in `before` for each entry of `after`, or -1. */
  const matches = new Array<number>(after.length).fill(-1);

  matchIdentical(before, after, matches);

  for (const gap of gaps(matches, before.length)) {
    const [bStart, bEnd] = gap.before;
    const [aStart, aEnd] = gap.after;
    if ((bEnd - bStart) * (aEnd - aStart) > MAX_ALIGNMENT_CELLS) continue;
    const pairs = align(bEnd - bStart, aEnd - aStart, (r, c) =>
      affinity(before[bStart + r]!, after[aStart + c]!),
    );
    for (const [r, c] of pairs) matches[aStart + c] = bStart + r;
  }

  matchMoved(before, after, matches);
  matchShortBetweenNeighbours(before, after, matches);

  const ids = new Map<Block, string>();
  after.forEach((entry, i) => {
    const match = matches[i]!;
    ids.set(entry.block, match >= 0 ? before[match]!.block.id : createId());
  });
  return { ...next, blocks: next.blocks.map((block) => withIds(block, ids)) };
}

function matchIdentical(before: Entry[], after: Entry[], matches: number[]) {
  let start = 0;
  while (start < before.length && start < after.length && before[start]!.key === after[start]!.key) {
    matches[start] = start;
    start++;
  }
  let bEnd = before.length;
  let aEnd = after.length;
  while (bEnd > start && aEnd > start && before[bEnd - 1]!.key === after[aEnd - 1]!.key) {
    matches[--aEnd] = --bEnd;
  }
  const rows = bEnd - start;
  const columns = aEnd - start;
  if (rows === 0 || columns === 0) return;
  if (rows * columns <= MAX_ALIGNMENT_CELLS * 4) {
    const pairs = align(rows, columns, (r, c) => (before[start + r]!.key === after[start + c]!.key ? 1 : 0));
    for (const [r, c] of pairs) matches[start + c] = start + r;
    return;
  }
  // Too long for a full comparison: anchor on texts that appear once on each side.
  const unique = (entries: Entry[], from: number, to: number) => {
    const seen = new Map<string, number>();
    for (let i = from; i < to; i++) seen.set(entries[i]!.key, seen.has(entries[i]!.key) ? -1 : i);
    return seen;
  };
  const beforeUnique = unique(before, start, bEnd);
  const afterUnique = unique(after, start, aEnd);
  let last = -1;
  for (let i = start; i < aEnd; i++) {
    const key = after[i]!.key;
    const match = beforeUnique.get(key) ?? -1;
    if (match > last && afterUnique.get(key) === i) {
      matches[i] = match;
      last = match;
    }
  }
}

function matchMoved(before: Entry[], after: Entry[], matches: number[]) {
  const used = new Set(matches);
  const free = new Map<string, number[]>();
  before.forEach((entry, i) => {
    if (used.has(i) || entry.text.length < SHORT_TEXT) return;
    free.set(entry.key, [...(free.get(entry.key) ?? []), i]);
  });
  after.forEach((entry, i) => {
    if (matches[i] !== -1) return;
    const match = free.get(entry.key)?.shift();
    if (match !== undefined) matches[i] = match;
  });
}

function matchShortBetweenNeighbours(before: Entry[], after: Entry[], matches: number[]) {
  const used = new Set(matches);
  for (let i = 1; i < after.length - 1; i++) {
    if (matches[i] !== -1) continue;
    const previous = matches[i - 1]!;
    if (previous === -1 || matches[i + 1] !== previous + 2) continue;
    const candidate = before[previous + 1]!;
    const isShort = candidate.text.length < SHORT_TEXT || after[i]!.text.length < SHORT_TEXT;
    if (!used.has(previous + 1) && isShort && candidate.block.type === after[i]!.block.type) {
      matches[i] = previous + 1;
      used.add(previous + 1);
    }
  }
}

function withIds(block: Block, ids: ReadonlyMap<Block, string>): Block {
  const id = ids.get(block)!;
  const inner = (blocks: Block[]) => blocks.map((child) => withIds(child, ids));
  switch (block.type) {
    case "quote":
    case "callout":
      return { ...block, id, blocks: inner(block.blocks) };
    case "list":
      return { ...block, id, items: block.items.map(inner) };
    default:
      return { ...block, id };
  }
}
