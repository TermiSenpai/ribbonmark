import type { Block, ContentDocument, Media } from "./schema.ts";
import { allBlocks, textBlocks } from "./text.ts";

const isSeen = ({ kind }: Media) => kind !== "audio";

/** The pictures and videos of a block. What is only heard is not one of them. */
export const picturesOf = (block: Block): Media[] =>
  (block.type === "media" ? [block.media] : block.type === "gallery" ? block.items : []).filter(isSeen);

/** Whether a chapter is told by its pictures, as a comic. There every picture is part of the progress. */
export const isPictorial = (document: ContentDocument) =>
  allBlocks(document).filter((block) => picturesOf(block).length > 0).length > textBlocks(document).length;

/** Pages of a chapter told by its pictures. Any other one has none: its pictures go with the text. */
export const countPages = (document: ContentDocument) =>
  isPictorial(document) ? allBlocks(document).flatMap(picturesOf).length : 0;

/** What looking at a page takes, in words: some ten seconds. */
export const WORDS_PER_PAGE = 40;

/** How long something is, in words, also when it hardly has any. */
export const effortOf = ({ words, pages }: { words: number; pages: number }) =>
  words + pages * WORDS_PER_PAGE;
