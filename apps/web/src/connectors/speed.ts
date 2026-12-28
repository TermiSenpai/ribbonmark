import type { ReadingSpeed, WorkSummary } from "@app/api-contract";
import { WORDS_PER_PAGE } from "@app/content";
import { WORDS_PER_MINUTE } from "@app/reader";

export type Length = Pick<WorkSummary, "words" | "pages">;

const average = { words: WORDS_PER_MINUTE, pages: WORDS_PER_MINUTE / WORDS_PER_PAGE };
/** Outside of this, what was measured was something else. */
const limits = { words: [80, 800], pages: [0.5, 30] } as const;
let speed = average;

const within = (value: number | null, kind: keyof typeof limits) =>
  value === null ? average[kind] : Math.min(limits[kind][1], Math.max(limits[kind][0], value));

/** How fast whoever uses the app reads. Every time shown from then on follows it. */
export function setReadingSpeed({ wordsPerMinute, pagesPerMinute }: ReadingSpeed) {
  speed = { words: within(wordsPerMinute, "words"), pages: within(pagesPerMinute, "pages") };
}

export const minutesOf = ({ words, pages }: Length) => words / speed.words + pages / speed.pages;

export function minutesLeft(chapter: Length, progress: number): number {
  const left = minutesOf(chapter) * (1 - progress);
  return left <= 0 ? 0 : Math.max(1, Math.round(left));
}
