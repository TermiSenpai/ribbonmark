import { blockText, type ContentDocument, textBlocks } from "@app/content";

type Text = { title: string | null; document: ContentDocument };

/** Part of the paragraphs of a chapter that has to be in another one to believe that it is the same. */
const MIN_SHARED = 0.3;
const MIN_PARAGRAPH = 12;

const plain = (title: string | null) =>
  title
    ?.normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim() ?? "";

const paragraphs = (document: ContentDocument) =>
  new Set(
    textBlocks(document)
      .map(blockText)
      .filter((text) => text.length >= MIN_PARAGRAPH),
  );

/**
 * Tells which chapter of a work is each one of its new version, or -1: by its text, then by its title, and
 * last by its place between two that are known.
 */
export function pairChapters(before: readonly Text[], after: readonly Text[]): number[] {
  const pairs = new Array<number>(after.length).fill(-1);
  const taken = new Set<number>();
  const pair = (next: number, previous: number) => {
    pairs[next] = previous;
    taken.add(previous);
  };

  const texts = before.map(({ document }) => paragraphs(document));
  const owners = new Map<string, number[]>();
  texts.forEach((own, index) => {
    for (const text of own) owners.set(text, [...(owners.get(text) ?? []), index]);
  });
  const candidates = after.flatMap(({ document }, next) => {
    const own = paragraphs(document);
    const shared = new Map<number, number>();
    for (const text of own) {
      for (const owner of owners.get(text) ?? []) shared.set(owner, (shared.get(owner) ?? 0) + 1);
    }
    return [...shared].map(([previous, count]) => ({
      next,
      previous,
      score: count / Math.min(own.size, texts[previous]!.size),
      count,
    }));
  });
  candidates.sort((a, b) => b.score - a.score || b.count - a.count || a.next - b.next);
  for (const { next, previous, score } of candidates) {
    if (score >= MIN_SHARED && pairs[next] === -1 && !taken.has(previous)) pair(next, previous);
  }

  after.forEach(({ title }, next) => {
    if (pairs[next] !== -1 || !plain(title)) return;
    const same = before.flatMap((chapter, index) =>
      !taken.has(index) && plain(chapter.title) === plain(title) ? [index] : [],
    );
    if (same.length === 1) pair(next, same[0]!);
  });

  // As many without a pair on both sides: they were rewritten.
  for (let start = 0; start < after.length; start++) {
    if (pairs[start] !== -1) continue;
    let end = start;
    while (end < after.length && pairs[end] === -1) end++;
    const from = start === 0 ? 0 : pairs[start - 1]! + 1;
    const to = end === after.length ? before.length : pairs[end]!;
    const free = Array.from({ length: Math.max(0, to - from) }, (_, index) => from + index);
    if (free.length === end - start && free.every((index) => !taken.has(index))) {
      for (const [index, previous] of free.entries()) pair(start + index, previous);
    }
    start = end;
  }
  return pairs;
}
