import {
  type ChapterSummary,
  imageWidths,
  type MediaCounts,
  sizedUrl,
  type WorkState,
  type WorkSummary,
} from "@app/api-contract";
import { allBlocks, blockText, type ContentDocument, saysItsNumber } from "@app/content";
import { formatReadingTime, formatTimeAgo } from "@app/i18n";
import type { BadgeTone, CountItem, CoverProps } from "@app/ui";
import type { TFunction } from "i18next";
import { kindText, statusText } from "../i18n.ts";
import { progressOfWork } from "./catalogue.ts";
import { type Length, minutesOf } from "./speed.ts";

type Covered = Pick<WorkSummary, "title" | "authors" | "coverAssetId"> &
  Partial<Pick<WorkSummary, "ageRating">>;

const ADULT_AGE = 18;

export const coverOf = (work: Covered): CoverProps => ({
  title: work.title,
  authors: work.authors.join(", ") || undefined,
  // Not every rating is an age.
  ...(Number(work.ageRating) >= ADULT_AGE && { sensitive: true }),
  ...(work.coverAssetId && imageOf(work.coverAssetId)),
});

/** A picture in every width the server has it. The browser takes the one it needs. */
export const imageOf = (assetId: string) => ({
  src: sizedUrl(assetId, 640),
  srcSet: imageWidths.map((width) => `${sizedUrl(assetId, width)} ${width}w`).join(", "),
});

/** What it takes to read a text, or to look at some pages. */
export const readingTime = (length: Length, t: TFunction) => formatReadingTime(minutesOf(length), t);

const pagesText = ({ pages }: Length, t: TFunction) => (pages > 0 ? t("work.pages", { count: pages }) : null);

/** Who tells it and how long it is. */
export const chapterMeta = (chapter: Pick<ChapterSummary, "narrator"> & Length, t: TFunction) =>
  [chapter.narrator, pagesText(chapter, t), readingTime(chapter, t)].filter(Boolean).join(", ");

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

/** The place of a chapter and its title. A title that brings its own number is enough: «2. Capítulo 1» says two. */
export function chapterName({ number, title }: Pick<ChapterSummary, "number" | "title">, t: TFunction) {
  if (!title) return t("work.chapter", { number });
  return saysItsNumber(title) ? title : t("work.chapterTitle", { number, title });
}

export const workMeta = (work: WorkSummary, t: TFunction) =>
  [
    kindText(t, work.kind),
    statusText(t, work.status).toLocaleLowerCase(),
    t("work.chapters", { count: work.chapterCount }),
    readingTime(work, t),
  ].join(", ");

const timeLeft = (work: WorkSummary, t: TFunction) =>
  formatReadingTime(minutesOf(work) * (1 - progressOfWork(work)), t);

/** What a work is and how it stands, in one line. */
export function workLine(work: WorkSummary, t: TFunction): string {
  const isSingle = work.chapterCount === 1;
  const place: Record<WorkState, () => string> = {
    pending: () => (isSingle ? readingTime(work, t) : t("work.chapters", { count: work.chapterCount })),
    reading: () =>
      isSingle || !work.next
        ? t("work.left", { time: timeLeft(work, t) })
        : t("work.chapterOf", { number: work.next.number, total: work.chapterCount }),
    finished: () => t("state.finished").toLocaleLowerCase(),
    paused: () => t("state.paused").toLocaleLowerCase(),
    dropped: () => t("state.dropped").toLocaleLowerCase(),
  };
  return `${kindText(t, work.kind)}, ${place[work.state]()}`;
}

/** Who wrote it, when, and its place in a series. */
export function bylineOf(work: WorkSummary, t: TFunction): string {
  const { series, seriesNumber, year } = work;
  const authors = [...work.authors, year].filter((part) => part !== null).join(", ");
  const place =
    series &&
    (seriesNumber === null
      ? t("work.ofSeries", { series })
      : t("work.book", { series, number: seriesNumber }));
  return [authors, place].filter(Boolean).join(". ");
}

export const percentOf = (value: number) =>
  value >= 1 ? 100 : Math.min(99, Math.round(Math.max(0, value) * 100));

/** For the bar of a work. Without having started, there is no bar. */
export const progressOf = (work: WorkSummary, t: TFunction) =>
  work.reading && work.state !== "pending"
    ? { value: progressOfWork(work), label: t("work.progress") }
    : undefined;

export function progressText(work: WorkSummary, t: TFunction): string {
  const percent = percentOf(progressOfWork(work));
  return percent === 100
    ? t("work.read", { percent })
    : t("work.readLeft", { percent, time: timeLeft(work, t) });
}

export const lastReadText = (readAt: string, chapter: string, language: string, t: TFunction) =>
  `${t("work.chapterShort", { number: chapter })}, ${formatTimeAgo(new Date(readAt), language, t)}`;

export const stateTones: Record<WorkState, BadgeTone> = {
  pending: "neutral",
  reading: "info",
  finished: "success",
  paused: "warning",
  dropped: "neutral",
};

/** How many pictures, videos and audios there are, without the ones there are none of. */
export const countsOf = (media: MediaCounts, t: TFunction): CountItem[] =>
  (["images", "animations", "videos", "audios"] as const)
    .filter((kind) => media[kind] > 0)
    .map((kind) => ({ kind, label: t(`media.${kind}`, { count: media[kind] }) }));
export const mediaTotal = ({ images, animations, videos, audios }: MediaCounts) =>
  images + animations + videos + audios;

/** A chapter that arrived later and has not been opened yet. */
export const isUnread = (chapter: ChapterSummary) => !chapter.finished && chapter.progress === 0;

export type ReadAction = {
  chapterId: string;
  label: string;
  /** It was read to its end: it leads to the first chapter, with nothing read. */
  startsAgain?: true;
} | null;

/** Where the main button of a work leads, and what it says. */
export function readAction(work: WorkSummary, t: TFunction): ReadAction {
  const { next, reading } = work;
  if (!next) {
    if (!reading) return null;
    const { chapterId, chapterNumber } = reading;
    if (work.status !== "ongoing" || work.chapterCount === 1)
      return { chapterId, label: t("work.readAgain"), startsAgain: true };
    return { chapterId, label: t("work.backTo", { number: chapterNumber }) };
  }
  if (!reading) return { chapterId: next.id, label: t("work.start") };
  return {
    chapterId: next.id,
    label: work.chapterCount === 1 ? t("work.continue") : t("work.continueAt", { number: next.number }),
  };
}
