import { z } from "zod";
import { isPictorial, picturesOf } from "./pictures.ts";
import type { ContentDocument } from "./schema.ts";
import { allBlocks, blockText, childBlocks, textBlocks } from "./text.ts";

const QUOTE_LENGTH = 60;
/** A shorter quote would match in the wrong place. */
const MIN_QUOTE_LENGTH = 12;

export const locatorSchema = z.object({
  chapterId: z.string(),
  contentRevision: z.number().int().nonnegative(),
  target: z.discriminatedUnion("type", [
    z.object({
      type: z.literal("block"),
      blockId: z.string(),
      charOffset: z.number().int().nonnegative(),
      /** 0..1, how far down a block without running text, such as a picture. */
      blockFraction: z.number().min(0).max(1).optional(),
    }),
    z.object({
      type: z.literal("page"),
      pageId: z.string(),
      index: z.number().int().nonnegative(),
    }),
  ]),
  /** Text right after the position, used when the block changed. */
  quote: z.string().optional(),
  /** 0..1, last resort. */
  chapterProgress: z.number().min(0).max(1),
});
export type Locator = z.infer<typeof locatorSchema>;

export type ResolvedPosition = {
  blockId: string;
  charOffset: number;
  blockFraction?: number;
  /** `approximate` must be told to the reader. */
  precision: "exact" | "quote" | "approximate";
};

/** What a picture counts for, in letters, in a chapter told by its pictures. */
const PICTURE_LENGTH = 250;

type Piece = { id: string; text: string; isText: boolean; length: number };

/** Every place a position can point to, in reading order. */
function pieces(document: ContentDocument): Piece[] {
  const withText = new Map(textBlocks(document).map((block) => [block.id, blockText(block)]));
  const pictureLength = isPictorial(document) ? PICTURE_LENGTH : 0;
  return allBlocks(document)
    .filter((block) => withText.has(block.id) || childBlocks(block).length === 0)
    .map((block) => {
      const text = withText.get(block.id);
      const length = text?.length ?? (picturesOf(block).length > 0 ? pictureLength : 0);
      return { id: block.id, text: text ?? "", isText: text !== undefined, length };
    });
}

/** 0..1, where each block starts. Measured like `chapterProgress`, so both can be compared. */
export function blockStarts(document: ContentDocument): Map<string, number> {
  const texts = new Map(pieces(document).map((piece) => [piece.id, piece.length]));
  const total = [...texts.values()].reduce((sum, length) => sum + length, 0);
  let before = 0;
  return new Map(
    allBlocks(document).map((block) => {
      const start = total === 0 ? 0 : before / total;
      before += texts.get(block.id) ?? 0;
      return [block.id, start];
    }),
  );
}

const lengthOf = (list: readonly Piece[]) => list.reduce((sum, piece) => sum + piece.length, 0);

export function createLocator(input: {
  document: ContentDocument;
  chapterId: string;
  contentRevision: number;
  blockId: string;
  charOffset: number;
  blockFraction?: number;
}): Locator {
  const all = pieces(input.document);
  const index = all.findIndex((piece) => piece.id === input.blockId);
  const text = all[index]?.text ?? "";
  const charOffset = Math.max(0, Math.min(input.charOffset, text.length));
  const total = lengthOf(all);
  const before = lengthOf(all.slice(0, Math.max(index, 0)));
  const inside = all[index]?.isText ? charOffset : (input.blockFraction ?? 0) * (all[index]?.length ?? 0);
  const quote = text.slice(charOffset, charOffset + QUOTE_LENGTH);
  return {
    chapterId: input.chapterId,
    contentRevision: input.contentRevision,
    target: {
      type: "block",
      blockId: input.blockId,
      charOffset,
      ...(input.blockFraction === undefined ? {} : { blockFraction: input.blockFraction }),
    },
    ...(quote ? { quote } : {}),
    chapterProgress: total === 0 ? 0 : (before + inside) / total,
  };
}

function closestIndexOf(text: string, quote: string, near: number): number {
  let best = -1;
  for (let i = text.indexOf(quote); i !== -1; i = text.indexOf(quote, i + 1)) {
    if (best === -1 || Math.abs(i - near) < Math.abs(best - near)) best = i;
  }
  return best;
}

/** Finds a saved position in the current text: same block, then nearby text, then percentage. */
export function resolveLocator(document: ContentDocument, locator: Locator): ResolvedPosition | null {
  const all = pieces(document);
  const blocks = all.filter((piece) => piece.isText || piece.length > 0);
  if (blocks.length === 0) return null;
  const { target, quote } = locator;

  if (target.type === "block") {
    const block = all.find((candidate) => candidate.id === target.blockId);
    if (block && !block.isText) {
      return {
        blockId: block.id,
        charOffset: 0,
        blockFraction: target.blockFraction ?? 0,
        precision: "exact",
      };
    }
    if (block) {
      const found = quote ? closestIndexOf(block.text, quote, target.charOffset) : -1;
      const charOffset = found === -1 ? Math.min(target.charOffset, block.text.length) : found;
      return { blockId: block.id, charOffset, precision: "exact" };
    }
  }

  const total = lengthOf(blocks);
  const wanted = locator.chapterProgress * total;

  if (quote && quote.length >= MIN_QUOTE_LENGTH) {
    let start = 0;
    let best: { blockId: string; charOffset: number; distance: number } | null = null;
    for (const block of blocks) {
      const charOffset = closestIndexOf(block.text, quote, wanted - start);
      const distance = Math.abs(start + charOffset - wanted);
      if (charOffset !== -1 && (!best || distance < best.distance)) {
        best = { blockId: block.id, charOffset, distance };
      }
      start += block.length;
    }
    if (best) return { blockId: best.blockId, charOffset: best.charOffset, precision: "quote" };
  }

  let start = 0;
  for (const block of blocks) {
    if (wanted < start + block.length) {
      const inside = wanted - start;
      return block.isText
        ? { blockId: block.id, charOffset: Math.floor(inside), precision: "approximate" }
        : {
            blockId: block.id,
            charOffset: 0,
            blockFraction: inside / block.length,
            precision: "approximate",
          };
    }
    start += block.length;
  }
  const last = blocks.at(-1)!;
  return { blockId: last.id, charOffset: last.text.length, precision: "approximate" };
}
