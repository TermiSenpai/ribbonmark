import type { ChapterSize, ChapterSummary } from "@app/api-contract";
import type { TFunction } from "i18next";
import type { Download } from "../offline/downloads.ts";

/** Which chapters are wanted: all of them, the next ones, or the ones without reading. */
export type Reach = "all" | "next" | "unread";
export const NEXT_CHAPTERS = 10;

const unreadOf = (chapters: readonly ChapterSummary[]) => chapters.filter(({ finished }) => !finished);
const nextOf = (chapters: readonly ChapterSummary[], nextId: string | undefined) => {
  const start = chapters.findIndex(({ id }) => id === nextId);
  return start === -1 ? [] : chapters.slice(start, start + NEXT_CHAPTERS);
};

export function reachesOf(chapters: readonly ChapterSummary[], nextId: string | undefined): Reach[] {
  const unread = unreadOf(chapters).length;
  return [
    "all",
    ...(nextId && chapters.length > NEXT_CHAPTERS ? ["next" as const] : []),
    ...(unread > 0 && unread < chapters.length ? ["unread" as const] : []),
  ];
}

/** Null for all of them, as downloads understand it. */
export function idsOf(
  reach: Reach,
  chapters: readonly ChapterSummary[],
  nextId: string | undefined,
): string[] | null {
  if (reach === "all") return null;
  return (reach === "next" ? nextOf(chapters, nextId) : unreadOf(chapters)).map(({ id }) => id);
}

/** What the chapters take, and how much of it are videos and audios. */
export function weightOf(sizes: readonly ChapterSize[], ids: readonly string[] | null, withSounds: boolean) {
  const wanted = ids === null ? sizes : sizes.filter(({ id }) => ids.includes(id));
  const sum = (value: (size: ChapterSize) => number) =>
    wanted.reduce((total, size) => total + value(size), 0);
  const sounds = sum((size) => size.sounds);
  return { total: sum(({ text, pictures }) => text + pictures) + (withSounds ? sounds : 0), sounds };
}

/** "Chapters 12 to 20" when they go one after another. */
export function placesText(
  ids: ReadonlySet<string>,
  chapters: readonly ChapterSummary[] | undefined,
  t: TFunction,
): string {
  const places = (chapters ?? []).flatMap(({ id }, index) => (ids.has(id) ? [index] : []));
  const [first] = places;
  const last = places.at(-1);
  const isWhole = places.length === chapters?.length && places.length > 1;
  const isRow = first !== undefined && last !== undefined && last - first === places.length - 1;
  if (!chapters || !isRow || isWhole || places.length < ids.size)
    return t("work.chapters", { count: ids.size });
  const from = chapters[first]!.number;
  if (first === last) return t("work.chapter", { number: from });
  return t("downloads.range", { from, to: chapters[last]!.number });
}

export function downloadLine(
  download: Download,
  chapters: readonly ChapterSummary[] | undefined,
  isOnline: boolean,
  t: TFunction,
): string {
  const { state, total, done, bytes, chapterIds } = download;
  if (state !== "ready") {
    if (total === 0 && state === "working") return t("downloads.preparing");
    const how = t(`downloads.${state === "waiting" && !isOnline ? "offline" : state}`);
    return total === 0 ? how : t("downloads.left", { how, count: total - done, total });
  }
  // A story of one chapter is there or it is not.
  const places =
    total === 1 && download.plan.chapterIds === null
      ? t("downloads.whole")
      : placesText(chapterIds, chapters, t);
  return bytes.sounds > 0 ? t("downloads.withSounds", { places }) : places;
}

const PARTS = ["sounds", "pictures", "text"] as const;
export type SpacePart = (typeof PARTS)[number];

/** What each kind of file takes, out of all the room there is. */
export function shareOfSpace(list: readonly Download[], free: number | null) {
  const sums = PARTS.map((id) => ({
    id,
    bytes: list.reduce((total, { bytes }) => total + bytes[id], 0),
  })).filter(({ bytes }) => bytes > 0);
  const used = sums.reduce((total, { bytes }) => total + bytes, 0);
  const room = used + (free ?? 0);
  return { used, parts: sums.map((part) => ({ ...part, share: part.bytes / room })) };
}
