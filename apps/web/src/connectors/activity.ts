import { type DayTotal, type FinishedWork, type Session, SLOWEST_READING } from "@app/api-contract";
import type { TFunction } from "i18next";
import { addDays, dateOf, dayOf } from "../days.ts";

export const periodKinds = ["week", "month", "year"] as const;
export type PeriodKind = (typeof periodKinds)[number];
/** Both days are included. */
export type Period = { from: string; to: string };

/** Mondays first. */
const weekdayOf = (day: string) => (dateOf(day).getDay() + 6) % 7;
export const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/** The one with that day, or some before it. */
export function periodOf(kind: PeriodKind, today: string, offset: number): Period {
  if (kind === "week") {
    const from = addDays(today, offset * 7 - weekdayOf(today));
    return { from, to: addDays(from, 6) };
  }
  const now = dateOf(today);
  const year = now.getFullYear();
  const month = now.getMonth();
  const [first, last] =
    kind === "month"
      ? [new Date(year, month + offset, 1), new Date(year, month + offset + 1, 0)]
      : [new Date(year + offset, 0, 1), new Date(year + offset, 11, 31)];
  return { from: dayOf(first), to: dayOf(last) };
}

export function periodTitle(
  kind: PeriodKind,
  { from, to }: Period,
  today: string,
  language: string,
  t: TFunction,
) {
  if (kind === "week") {
    if (from <= today && today <= to) return t("activity.thisWeek");
    const format = new Intl.DateTimeFormat(language, { day: "numeric", month: "short", year: "numeric" });
    return format.formatRange(dateOf(from), dateOf(to));
  }
  const parts: Intl.DateTimeFormatOptions =
    kind === "month" ? { month: "long", year: "numeric" } : { year: "numeric" };
  return capitalize(new Intl.DateTimeFormat(language, parts).format(dateOf(from)));
}

export type TimeBar = {
  id: string;
  /** Under the bar. */
  label: string;
  /** Said whole. */
  name: string;
  seconds: number;
  isNow: boolean;
};

export function barsOf(
  kind: PeriodKind,
  { from, to }: Period,
  days: DayTotal[],
  today: string,
  language: string,
): TimeBar[] {
  const read = new Map<string, number>();
  // A year is told by months.
  const idOf = (day: string) => (kind === "year" ? day.slice(0, 7) : day);
  for (const { day, seconds } of days) read.set(idOf(day), (read.get(idOf(day)) ?? 0) + seconds);
  const starts: string[] = [];
  if (kind === "year") {
    for (let month = 1; month <= 12; month++)
      starts.push(`${from.slice(0, 4)}-${String(month).padStart(2, "0")}-01`);
  } else for (let day = from; day <= to; day = addDays(day, 1)) starts.push(day);

  const labels: Record<PeriodKind, Intl.DateTimeFormatOptions> = {
    week: { weekday: "narrow" },
    month: { day: "numeric" },
    year: { month: "narrow" },
  };
  const label = new Intl.DateTimeFormat(language, labels[kind]);
  const name = new Intl.DateTimeFormat(
    language,
    kind === "year" ? { month: "long", year: "numeric" } : { weekday: "long", day: "numeric", month: "long" },
  );
  return starts.map((start) => ({
    id: idOf(start),
    label: label.format(dateOf(start)),
    name: name.format(dateOf(start)),
    seconds: read.get(idOf(start)) ?? 0,
    isNow: idOf(start) === idOf(today),
  }));
}

export function totalsOf(sessions: Session[], finished: FinishedWork[], { from, to }: Period) {
  const texts = sessions.filter(
    ({ words, seconds }) => words > 0 && words * 60 >= seconds * SLOWEST_READING.words,
  );
  const words = texts.reduce((sum, session) => sum + session.words, 0);
  const seconds = texts.reduce((sum, session) => sum + session.seconds, 0);
  return {
    seconds: sessions.reduce((sum, session) => sum + session.seconds, 0),
    chapters: sessions.filter((session) => session.finished).length,
    works: finished.filter(({ finishedAt }) => {
      const day = dayOf(new Date(finishedAt));
      return from <= day && day <= to;
    }).length,
    wordsPerMinute: seconds === 0 ? null : Math.round((words / seconds) * 60),
  };
}

export function kindShares(sessions: Session[]) {
  const total = sessions.reduce((sum, { seconds }) => sum + seconds, 0);
  return [...Map.groupBy(sessions, ({ workKind }) => workKind)]
    .map(([kind, items]) => {
      const seconds = items.reduce((sum, session) => sum + session.seconds, 0);
      return { kind, seconds, share: seconds / total };
    })
    .sort((a, b) => b.seconds - a.seconds);
}

export type HistoryItem = Pick<
  Session,
  "workId" | "workTitle" | "workAuthors" | "workChapters" | "coverAssetId" | "available" | "finished"
> & {
  seconds: number;
  /** Numbers of the chapters, in the order they were read. */
  chapters: string[];
  /** The last one, to go back to it. */
  chapterId: string;
  at: string;
};
export type HistoryDay = { day: string; seconds: number; items: HistoryItem[] };

/** What was read each day, a row for every work. The sessions come with the last one first. */
export function historyByDay(sessions: Session[]): HistoryDay[] {
  return [...Map.groupBy(sessions, ({ day }) => day)].map(([day, ofDay]) => ({
    day,
    seconds: ofDay.reduce((sum, { seconds }) => sum + seconds, 0),
    items: [...Map.groupBy(ofDay, ({ workId }) => workId).values()].map((ofWork) => {
      const last = ofWork[0]!;
      return {
        workId: last.workId,
        workTitle: last.workTitle,
        workAuthors: last.workAuthors,
        workChapters: last.workChapters,
        coverAssetId: last.coverAssetId,
        available: last.available,
        finished: ofWork.some((session) => session.finished),
        seconds: ofWork.reduce((sum, { seconds }) => sum + seconds, 0),
        chapters: [...new Set(ofWork.toReversed().map(({ chapterNumber }) => chapterNumber))],
        chapterId: last.chapterId,
        at: last.updatedAt,
      };
    }),
  }));
}

/** The time between two dates, with all that was read of a work since it was last started. */
export function readingOf(
  sessions: Session[],
  since: string | null,
): { from: string; to: string; seconds: number } | null {
  const own = sessions.filter(({ startedAt }) => since === null || startedAt >= since);
  if (own.length === 0) return null;
  return {
    from: own.map(({ startedAt }) => startedAt).sort()[0]!,
    to: own
      .map(({ updatedAt }) => updatedAt)
      .sort()
      .at(-1)!,
    seconds: own.reduce((sum, { seconds }) => sum + seconds, 0),
  };
}

/** One date if both are the same day. */
export function datesText(
  from: string,
  to: string,
  today: string,
  language: string,
  month: "long" | "short" = "long",
): string {
  const [first, last] = [new Date(from), new Date(to)];
  const isThisYear = [first, last].every((date) => dayOf(date).slice(0, 4) === today.slice(0, 4));
  return new Intl.DateTimeFormat(language, {
    day: "numeric",
    month,
    ...(!isThisYear && { year: "numeric" }),
  }).formatRange(first, last);
}

const MAX_NAMED = 3;

/** A work with a single chapter does not talk about chapters. */
export function chaptersText(
  { chapters, workChapters, finished }: Pick<HistoryItem, "chapters" | "workChapters" | "finished">,
  language: string,
  t: TFunction,
): string | null {
  if (workChapters <= 1) return finished ? t("activity.wholeWork") : null;
  if (chapters.length === 1) return t("work.chapterShort", { number: chapters[0] });
  if (chapters.length > MAX_NAMED) return t("work.chapters", { count: chapters.length });
  return t("activity.chaptersShort", { numbers: new Intl.ListFormat(language).format(chapters) });
}

const NEAR_DAYS = 6;

export function dayTitle(day: string, today: string, language: string, t: TFunction): string {
  if (day === today) return t("activity.today");
  if (day === addDays(today, -1)) return t("activity.yesterday");
  const isNear = day < today && day >= addDays(today, -NEAR_DAYS);
  const isThisYear = day.slice(0, 4) === today.slice(0, 4);
  const parts: Intl.DateTimeFormatOptions = isNear
    ? { weekday: "long", day: "numeric" }
    : { day: "numeric", month: "long", ...(!isThisYear && { year: "numeric" }) };
  return capitalize(new Intl.DateTimeFormat(language, parts).format(dateOf(day)));
}

/** Without a goal, any day with something read counts. */
const isReached = (seconds: number, goal: number) => seconds > 0 && seconds >= goal * 60;

/** Days in a row. Today does not break it while there is time left to read. */
export function streakOf(days: DayTotal[], today: string, goal: number): number {
  const reached = new Set(days.filter(({ seconds }) => isReached(seconds, goal)).map(({ day }) => day));
  let day = reached.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (reached.has(day)) {
    count++;
    day = addDays(day, -1);
  }
  return count;
}

export function weekOf(days: DayTotal[], today: string, goal: number, language: string) {
  return barsOf("week", periodOf("week", today, 0), days, today, language).map(
    ({ id, label, name, seconds, isNow }) => ({
      id,
      label,
      name,
      isDone: isReached(seconds, goal),
      isToday: isNow,
    }),
  );
}
