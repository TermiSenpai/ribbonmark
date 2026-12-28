import { z } from "zod";
import type { ContentDocument } from "./schema.ts";
import { allBlocks, blockText, childBlocks, textBlocks } from "./text.ts";

const CONTEXT_LENGTH = 48;
const BOOKMARK_LENGTH = 160;
/** Long enough to be found by itself anywhere in the chapter. */
const DISTINCTIVE_LENGTH = 25;
/** What must match around a shorter text to believe that it is the same one. */
const MIN_CONTEXT = 12;
/** Part of the letters of a retouched passage that may have changed. */
const MAX_CHANGE = 0.4;
/** The same, when the text right before it or right after it is still there. */
const MAX_CHANGE_IN_CONTEXT = 0.6;
const MIN_WORDS = 4;
const MIN_WORDS_IN_CONTEXT = 2;
const MAX_COMPARISONS = 6_000_000;

const pointSchema = z.object({ blockId: z.string(), offset: z.number().int().nonnegative() });
export type AnchorPoint = z.infer<typeof pointSchema>;

/** A passage of a chapter. It carries its text, so that it can be found again after an edit. */
export const anchorSchema = z.object({
  contentRevision: z.number().int().nonnegative(),
  start: pointSchema,
  end: pointSchema,
  /** Empty for something without running text, such as a picture. */
  quote: z.string().max(50_000),
  before: z.string().max(CONTEXT_LENGTH),
  after: z.string().max(CONTEXT_LENGTH),
  /** 0..1, where it starts in the chapter. Gives the order. */
  progress: z.number().min(0).max(1),
});
export type Anchor = z.infer<typeof anchorSchema>;

type Piece = { id: string; text: string };

/** Everything that can be marked, in reading order. */
function pieces(document: ContentDocument): Piece[] {
  const main = { ...document, footnotes: [] };
  const notes = { ...document, blocks: document.footnotes.flatMap((note) => note.blocks), footnotes: [] };
  return [main, notes].flatMap((part) => {
    const withText = new Map(textBlocks(part).map((block) => [block.id, blockText(block)]));
    return allBlocks(part)
      .filter((block) => withText.has(block.id) || childBlocks(block).length === 0)
      .map((block) => ({ id: block.id, text: withText.get(block.id) ?? "" }));
  });
}

/**
 * The chapter as one line of text. A paragraph break counts the same as a space,
 * so splitting and joining paragraphs changes nothing here.
 */
class Line {
  readonly pieces: Piece[];
  readonly text: string;
  /** Piece and offset of every character. */
  private readonly owner: Int32Array;
  private readonly offset: Int32Array;

  constructor(document: ContentDocument) {
    this.pieces = pieces(document);
    const size = this.pieces.reduce((sum, piece) => sum + piece.text.length + 1, 0);
    this.owner = new Int32Array(size);
    this.offset = new Int32Array(size);
    const characters: string[] = [];
    let afterSpace = true;
    const add = (character: string, piece: number, offset: number) => {
      const isSpace = /\s/.test(character);
      if (isSpace && afterSpace) return;
      this.owner[characters.length] = piece;
      this.offset[characters.length] = offset;
      characters.push(isSpace ? " " : character);
      afterSpace = isSpace;
    };
    this.pieces.forEach(({ text }, piece) => {
      for (let i = 0; i < text.length; i++) add(text[i]!, piece, i);
      if (text) add(" ", piece, text.length);
    });
    this.text = characters.join("");
  }

  /** First character at a point or after it. */
  indexOf({ blockId, offset }: AnchorPoint): number {
    const piece = this.pieces.findIndex((candidate) => candidate.id === blockId);
    if (piece === -1) return -1;
    let low = 0;
    let high = this.text.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      const isBefore =
        this.owner[middle]! < piece || (this.owner[middle] === piece && this.offset[middle]! < offset);
      if (isBefore) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  startAt = (index: number): AnchorPoint => ({
    blockId: this.pieces[this.owner[index]!]!.id,
    offset: this.offset[index]!,
  });
  endAt = (index: number): AnchorPoint => {
    const { blockId, offset } = this.startAt(index - 1);
    return { blockId, offset: offset + 1 };
  };
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

function anchorAt(line: Line, contentRevision: number, start: AnchorPoint, end: AnchorPoint): Anchor | null {
  const first = line.pieces.findIndex((piece) => piece.id === start.blockId);
  const last = line.pieces.findIndex((piece) => piece.id === end.blockId);
  if (first === -1 || last < first) return null;
  if (first === last && line.pieces[first]!.text === "") {
    const index = line.indexOf(start);
    return {
      contentRevision,
      start: { blockId: start.blockId, offset: 0 },
      end: { blockId: start.blockId, offset: 0 },
      quote: "",
      ...around(line.text, index, index),
    };
  }
  let from = line.indexOf(start);
  let to = line.indexOf(end);
  while (from < to && line.text[from] === " ") from++;
  while (to > from && line.text[to - 1] === " ") to--;
  if (from >= to) return null;
  const range = { start: line.startAt(from), end: line.endAt(to) };
  return { contentRevision, ...range, quote: textBetween(line, range), ...around(line.text, from, to) };
}

function textBetween(line: Line, { start, end }: { start: AnchorPoint; end: AnchorPoint }) {
  const first = line.pieces.findIndex((piece) => piece.id === start.blockId);
  const last = line.pieces.findIndex((piece) => piece.id === end.blockId);
  return line.pieces
    .slice(first, last + 1)
    .map(({ text }, index) =>
      text.slice(index === 0 ? start.offset : 0, index === last - first ? end.offset : undefined),
    )
    .filter(Boolean)
    .join("\n");
}

const around = (text: string, from: number, to: number) => ({
  before: text.slice(Math.max(0, from - CONTEXT_LENGTH), from),
  after: text.slice(to, to + CONTEXT_LENGTH),
  progress: text.length === 0 ? 0 : Math.min(1, from / text.length),
});

/** Null when there is no text between the two points. */
export function createAnchor(
  document: ContentDocument,
  contentRevision: number,
  start: AnchorPoint,
  end: AnchorPoint,
): Anchor | null {
  return anchorAt(new Line(document), contentRevision, start, end);
}

/** A bookmark is not a passage the reader chose, so it takes the sentence they are at. */
export function bookmarkAnchor(
  document: ContentDocument,
  contentRevision: number,
  { blockId, offset }: AnchorPoint,
): Anchor | null {
  const line = new Line(document);
  const text = line.pieces.find((piece) => piece.id === blockId)?.text;
  if (text === undefined) return null;
  const sentences = [...text.matchAll(/.+?(?:[.!?…]+["»”’)]*(?=\s)|$)/gsu)];
  const start = text.slice(offset).trim() === "" ? (sentences.at(-1)?.index ?? 0) : offset;
  const isLongEnough = (end: number) => text.slice(start, end).trim().length >= MIN_CONTEXT;
  const sentenceEnd = sentences
    .map((sentence) => sentence.index + sentence[0].length)
    .find((end) => end > start && isLongEnough(end));
  const end = Math.min(sentenceEnd ?? text.length, start + BOOKMARK_LENGTH);
  return anchorAt(line, contentRevision, { blockId, offset: start }, { blockId, offset: end });
}

/**
 * The same passage in another version of the chapter, or null when it is no longer there.
 * It never guesses: a note in the wrong place is worse than a note that says its text is gone.
 */
export function resolveAnchor(
  document: ContentDocument,
  contentRevision: number,
  anchor: Anchor,
): Anchor | null {
  const line = new Line(document);
  if (anchor.quote === "") return anchorAt(line, contentRevision, anchor.start, anchor.end);
  const known = line.indexOf(anchor.start);
  const expected = known === -1 ? Math.round(anchor.progress * line.text.length) : known;
  const quote = oneLine(anchor.quote);
  const range =
    exact(line, anchor, quote, expected) ??
    between(line.text, anchor, quote, expected) ??
    similar(line.text, anchor, quote, expected);
  return range && anchorAt(line, contentRevision, line.startAt(range[0]), line.endAt(range[1]));
}

type Range = [from: number, to: number];

function* occurrences(text: string, wanted: string) {
  for (let i = text.indexOf(wanted); i !== -1; i = text.indexOf(wanted, i + 1)) yield i;
}

const isLetter = (character: string | undefined) =>
  character !== undefined && /[\p{L}\p{N}]/u.test(character);

/** The very same words, choosing between repetitions by what surrounds them. */
function exact(line: Line, anchor: Anchor, quote: string, expected: number): Range | null {
  const { text } = line;
  const cutsWord = {
    before: isLetter(anchor.before.at(-1)) && isLetter(quote[0]),
    after: isLetter(anchor.after[0]) && isLetter(quote.at(-1)),
  };
  let best: { from: number; score: number; distance: number } | null = null;
  for (const from of occurrences(text, quote)) {
    const to = from + quote.length;
    if (!cutsWord.before && isLetter(text[from - 1]) && isLetter(quote[0])) continue;
    if (!cutsWord.after && isLetter(text[to]) && isLetter(quote.at(-1))) continue;
    const isSameBlock = line.startAt(from).blockId === anchor.start.blockId;
    const context = sharedEnd(text.slice(0, from), anchor.before) + sharedStart(text.slice(to), anchor.after);
    if (quote.length < DISTINCTIVE_LENGTH && !isSameBlock && context < MIN_CONTEXT) continue;
    const score = context + (isSameBlock ? MIN_CONTEXT : 0);
    const distance = Math.abs(from - expected);
    if (!best || score > best.score || (score === best.score && distance < best.distance))
      best = { from, score, distance };
  }
  return best && [best.from, best.from + quote.length];
}

function sharedStart(a: string, b: string) {
  let length = 0;
  while (length < a.length && length < b.length && a[length] === b[length]) length++;
  return length;
}

function sharedEnd(a: string, b: string) {
  let length = 0;
  while (length < a.length && length < b.length && a.at(-1 - length) === b.at(-1 - length)) length++;
  return length;
}

/** The text changed, but what was right before and right after it did not. */
function between(text: string, anchor: Anchor, quote: string, expected: number): Range | null {
  const before = anchor.before.slice(-2 * MIN_CONTEXT);
  const after = anchor.after.slice(0, 2 * MIN_CONTEXT);
  if (before.trim().length < MIN_CONTEXT || after.trim().length < MIN_CONTEXT) return null;
  let best: Range | null = null;
  for (const start of occurrences(text, before)) {
    const from = start + before.length;
    const to = text.indexOf(after, from);
    if (to === -1 || to - from > 2 * quote.length + 30 || text.slice(from, to).trim() === "") continue;
    if (!best || Math.abs(from - expected) < Math.abs(best[0] - expected)) best = [from, to];
  }
  return best;
}

type Word = { text: string; from: number; to: number };
const wordsOf = (text: string): Word[] =>
  [...text.matchAll(/[\p{L}\p{N}]+/gu)].map(({ 0: word, index }) => ({
    text: word.toLocaleLowerCase(),
    from: index,
    to: index + word.length,
  }));

/** The closest passage, comparing whole words. Long words count more than short ones. */
function similar(text: string, anchor: Anchor, quote: string, expected: number): Range | null {
  const wanted = wordsOf(quote);
  let words = wordsOf(text);
  if (wanted.length < MIN_WORDS_IN_CONTEXT) return null;
  const reach = Math.floor(MAX_COMPARISONS / wanted.length);
  if (words.length > reach) {
    const middle = Math.max(
      0,
      words.findIndex((word) => word.from >= expected),
    );
    words = words.slice(Math.max(0, middle - (reach >> 1)), middle + (reach >> 1));
  }

  // Cheapest way to turn the start of the quote into words that end at each place of the text.
  let cost = new Float64Array(words.length + 1);
  let origin = Int32Array.from(cost, (_, index) => index);
  for (const { text: word } of wanted) {
    const nextCost = new Float64Array(words.length + 1);
    const nextOrigin = new Int32Array(words.length + 1);
    nextCost[0] = cost[0]! + word.length;
    for (let i = 1; i <= words.length; i++) {
      const other = words[i - 1]!.text;
      const replaced = cost[i - 1]! + (other === word ? 0 : Math.max(word.length, other.length));
      const removed = cost[i]! + word.length;
      const added = nextCost[i - 1]! + other.length;
      const least = Math.min(replaced, removed, added);
      nextCost[i] = least;
      nextOrigin[i] =
        least === replaced ? origin[i - 1]! : least === removed ? origin[i]! : nextOrigin[i - 1]!;
    }
    cost = nextCost;
    origin = nextOrigin;
  }

  const letters = wanted.reduce((sum, word) => sum + word.text.length, 0);
  const isInContext = ([from, to]: Range) =>
    sharedEnd(text.slice(0, from), anchor.before) >= MIN_CONTEXT ||
    sharedStart(text.slice(to), anchor.after) >= MIN_CONTEXT;
  let best: { range: Range; cost: number } | null = null;
  for (let end = 1; end <= words.length; end++) {
    const start = origin[end]!;
    const total = cost[end]!;
    if (total > MAX_CHANGE_IN_CONTEXT * letters || start >= end) continue;
    const range: Range = [words[start]!.from, words[end - 1]!.to];
    const isEnough = wanted.length >= MIN_WORDS && total <= MAX_CHANGE * letters;
    if (!isEnough && !isInContext(range)) continue;
    // At the same cost, a last word that was changed is still part of the passage.
    const isBetter = best && Math.abs(range[0] - expected) <= Math.abs(best.range[0] - expected);
    if (!best || total < best.cost || (total === best.cost && isBetter)) best = { range, cost: total };
  }
  return best?.range ?? null;
}
