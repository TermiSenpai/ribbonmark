import {
  assetUrl,
  type ChapterSummary,
  type Reading,
  type WorkDetail,
  type WorkSummary,
} from "@app/api-contract";
import { allBlocks, blockText, type ContentDocument } from "@app/content";
import { formatReadingTime, formatTimeAgo } from "@app/i18n";
import { WORDS_PER_MINUTE } from "@app/reader";
import type { CoverProps } from "@app/ui";
import type { TFunction } from "i18next";
import { kindText, statusText } from "../i18n.ts";

export const coverOf = (work: Pick<WorkSummary, "title" | "authors" | "coverAssetId">): CoverProps => ({
  title: work.title,
  authors: work.authors.join(", ") || undefined,
  src: work.coverAssetId ? assetUrl(work.coverAssetId) : undefined,
});

export const readingTime = (words: number, t: TFunction) => formatReadingTime(words / WORDS_PER_MINUTE, t);

/** Who tells it and how long it takes. */
export const chapterMeta = ({ narrator, words }: Pick<ChapterSummary, "narrator" | "words">, t: TFunction) =>
  [narrator, readingTime(words, t)].filter(Boolean).join(", ");

/** Headings of a chapter, with the one being read marked. */
export function sectionsOf(
  document: ContentDocument,
  currentBlockId: string | null,
  narrator: string | null,
) {
  const order = allBlocks(document).map((block) => block.id);
  const here = currentBlockId === null ? -1 : order.indexOf(currentBlockId);
  const sections = document.blocks
    .filter((block, index) => block.type === "heading" && !(index === 0 && narrator !== null))
    .map((block) => ({ id: block.id, title: blockText(block) }));
  const current = sections.findLast((section) => order.indexOf(section.id) <= here);
  return sections.map((section) => ({ ...section, current: section === current }));
}

export const chapterName = (chapter: Pick<ChapterSummary, "number" | "title">, t: TFunction) =>
  chapter.title
    ? t("work.chapterTitle", { number: chapter.number, title: chapter.title })
    : t("work.chapter", { number: chapter.number });

export const workMeta = (work: WorkSummary, t: TFunction) =>
  [
    kindText(t, work.kind),
    statusText(t, work.status).toLocaleLowerCase(),
    t("work.chapters", { count: work.chapterCount }),
    readingTime(work.words, t),
  ].join(", ");

export const readingMeta = (reading: Reading, language: string, t: TFunction) =>
  `${t("work.chapterShort", { number: reading.chapterNumber })}, ${formatTimeAgo(new Date(reading.readAt), language, t)}`;

export const progressOf = (reading: Reading) => (reading.chapterFinished ? 1 : reading.chapterProgress);

/** A chapter that arrived later and has not been opened yet. */
export const isUnread = (chapter: ChapterSummary) => !chapter.finished && chapter.progress === 0;

/** Most recently read first, then the most recently added. */
export const byRecentReading = (works: WorkSummary[]) =>
  works.toSorted((a, b) => (b.reading?.readAt ?? b.addedAt).localeCompare(a.reading?.readAt ?? a.addedAt));

export type ReadAction = { chapterId: string; label: string } | null;

/** Where the main button of a work leads, and what it says. */
export function readAction(work: WorkDetail, t: TFunction): ReadAction {
  const { chapters, reading } = work;
  const [first] = chapters;
  if (!first) return null;
  if (!reading) return { chapterId: first.id, label: t("work.start") };
  if (!reading.chapterFinished) return { chapterId: reading.chapterId, label: t("work.continue") };
  const next = chapters[chapters.findIndex((chapter) => chapter.id === reading.chapterId) + 1];
  return next
    ? { chapterId: next.id, label: t("work.readNext") }
    : { chapterId: reading.chapterId, label: t("work.readAgain") };
}
