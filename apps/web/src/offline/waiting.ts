import type {
  Chapter,
  ChapterSummary,
  ManualState,
  PositionInput,
  Reading,
  Review,
  WorkDetail,
  WorkState,
  WorkSummary,
} from "@app/api-contract";
import { effortOf } from "@app/content";
import type { Dated } from "./changes.ts";

/** What was done with a work on this device and the server does not know yet. */
export type Waiting = {
  places: PositionInput[];
  marks: Record<string, Dated<boolean>>;
  state?: Dated<ManualState | null> | undefined;
  review?: Dated<Review> | undefined;
};

/** The work as the server will say it when it knows everything. */
export function workWith(work: WorkDetail, waiting: Waiting): WorkDetail {
  const { places, marks, state, review } = waiting;
  if (places.length === 0 && Object.keys(marks).length === 0 && !state && !review) return work;

  const placeOf = new Map(places.map((place) => [place.locator.chapterId, place]));
  const lastRead = work.reading?.readAt ?? "";
  const chapters = work.chapters.map((chapter): ChapterSummary => {
    const mark = marks[chapter.id];
    // What the server knows of this chapter may be from later.
    const isNewer =
      chapter.id !== work.reading?.chapterId || isAfter(placeOf.get(chapter.id)?.readAt, lastRead);
    const place = isNewer ? placeOf.get(chapter.id) : undefined;
    const forgotten = mark?.value === false;
    const isOpenAgain = forgotten && place !== undefined && isAfter(place.readAt, mark.at);
    const before = forgotten ? { progress: 0, finished: false } : chapter;
    const now = forgotten && !isOpenAgain ? undefined : place;
    return {
      ...chapter,
      progress: now?.locator.chapterProgress ?? before.progress,
      finished: before.finished || (now?.finished ?? false) || mark?.value === true,
    };
  });

  const reading = readingOf(work, chapters, waiting);
  const from = chapters.findIndex(({ id }) => id === reading?.chapterId);
  const next =
    chapters.find(({ finished }, index) => !finished && index >= from) ??
    chapters.find(({ finished }) => !finished);
  const known = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  const isEmpty = review?.value.rating === null && review.value.text === "";
  return {
    ...work,
    chapters,
    reading,
    next: next ? { id: next.id, number: next.number } : null,
    state: stateOf(work, chapters, reading, state),
    newChapters: work.newChapters.filter(({ id }) => {
      const chapter = known.get(id);
      return !chapter || (chapter.progress === 0 && !chapter.finished);
    }),
    ...(review && { review: isEmpty ? null : review.value, rating: review.value.rating }),
  };
}

function readingOf(work: WorkDetail, chapters: ChapterSummary[], { places, marks }: Waiting): Reading | null {
  const isStarted = ({ progress, finished }: ChapterSummary) => progress > 0 || finished;
  const opened = places
    .filter(({ locator, readAt }) => {
      const mark = marks[locator.chapterId];
      return mark?.value !== false || isAfter(readAt, mark.at);
    })
    .reduce<PositionInput | null>(
      (last, place) => (isAfter(place.readAt, last?.readAt) ? place : last),
      null,
    );
  const isFromHere = opened !== null && isAfter(opened.readAt, work.reading?.readAt);
  const wanted = isFromHere ? opened.locator.chapterId : work.reading?.chapterId;
  const isWanted = (chapter: ChapterSummary) =>
    chapter.id === wanted && (isFromHere || marks[chapter.id]?.value !== false);
  const chapter = chapters.find(isWanted) ?? chapters.findLast(isStarted);
  if (!chapter) return null;

  const total = chapters.reduce((sum, item) => sum + effortOf(item), 0);
  const read = chapters.reduce((sum, item) => sum + effortOf(item) * (item.finished ? 1 : item.progress), 0);
  return {
    chapterId: chapter.id,
    chapterNumber: chapter.number,
    chapterTitle: chapter.title,
    chapterProgress: chapter.progress,
    chapterFinished: chapter.finished,
    workProgress: total === 0 ? 0 : read / total,
    readAt: (isFromHere ? opened.readAt : work.reading?.readAt) ?? marks[chapter.id]?.at ?? work.addedAt,
  };
}

function stateOf(
  work: WorkDetail,
  chapters: ChapterSummary[],
  reading: Reading | null,
  chosen: Waiting["state"],
): WorkState {
  if (chosen?.value && !isAfter(reading?.readAt, chosen.at)) return chosen.value;
  const isKept = !chosen && (work.state === "paused" || work.state === "dropped");
  // It was chosen after what the server knew had been read.
  if (isKept && !isAfter(reading?.readAt, work.reading?.readAt)) return work.state;
  if (!reading) return "pending";
  return chapters.every(({ finished }) => finished) ? "finished" : "reading";
}

/** What the lists of works show of one. */
export function summaryOf(work: WorkDetail): WorkSummary {
  const { chapters: _, warnings: __, review: ___, readings: ____, excerpt, folder, files, ...summary } = work;
  return summary;
}

export function chapterWith(chapter: Chapter, mark: Dated<boolean> | undefined): Chapter {
  const { position } = chapter;
  if (!mark) return chapter;
  if (mark.value) return position ? { ...chapter, position: { ...position, finished: true } } : chapter;
  if (isAfter(position?.readAt, mark.at)) return chapter;
  return { ...chapter, position: null, resetAt: mark.at };
}

const isAfter = (date: string | undefined, other: string | undefined) =>
  date !== undefined && (!other || Date.parse(date) > Date.parse(other));
