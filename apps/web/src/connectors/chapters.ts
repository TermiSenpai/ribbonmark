import type { ChapterSummary } from "@app/api-contract";

/** Up to these many, a work shows all its chapters. */
const ALL = 30;
const BEFORE = 4;
const AFTER = 7;

/** The chapters around the one that comes next. With few of them, all. */
export function chaptersAround(chapters: readonly ChapterSummary[], nextId: string | undefined) {
  if (chapters.length <= ALL) return [...chapters];
  const next = Math.max(
    0,
    chapters.findIndex(({ id }) => id === nextId),
  );
  const start = Math.max(0, Math.min(next - BEFORE, chapters.length - BEFORE - AFTER - 1));
  return chapters.slice(start, start + BEFORE + AFTER + 1);
}

/** Finds a chapter by the number a reader would write. */
export function chapterByNumber(chapters: readonly ChapterSummary[], text: string) {
  const clean = (number: string) =>
    number
      .trim()
      .replace(",", ".")
      .replace(/^0+(?=\d)/, "")
      .toLocaleLowerCase();
  const wanted = clean(text);
  return wanted === "" ? undefined : chapters.find(({ number }) => clean(number) === wanted);
}
