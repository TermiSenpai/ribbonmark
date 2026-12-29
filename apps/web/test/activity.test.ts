import type { Session } from "@app/api-contract";
import { spanish } from "@app/i18n/testing";
import { describe, expect, test } from "vitest";
import {
  barsOf,
  chaptersText,
  datesText,
  dayTitle,
  historyByDay,
  kindShares,
  periodOf,
  periodTitle,
  readingOf,
  streakOf,
  totalsOf,
  weekOf,
} from "../src/connectors/activity.ts";

const { t } = spanish();
const TODAY = "2026-12-28";

const session = (id: string, fields: Partial<Session> = {}): Session => ({
  id,
  workId: "w1",
  workTitle: "La sal",
  workAuthors: [],
  workKind: "novel",
  workChapters: 20,
  coverAssetId: null,
  chapterId: "c1",
  chapterNumber: "1",
  chapterTitle: null,
  available: true,
  day: TODAY,
  startedAt: `${fields.day ?? TODAY}T08:00:00.000Z`,
  updatedAt: `${fields.day ?? TODAY}T08:10:00.000Z`,
  seconds: 600,
  words: 2300,
  pages: 0,
  finished: false,
  ...fields,
});

describe("periods", () => {
  test("a week goes from Monday to Sunday", () => {
    expect(periodOf("week", TODAY, 0)).toEqual({ from: "2026-12-28", to: "2027-01-03" });
    expect(periodOf("week", "2026-12-27", 0)).toEqual({ from: "2026-12-21", to: "2026-12-27" });
    expect(periodOf("week", TODAY, -1)).toEqual({ from: "2026-12-21", to: "2026-12-27" });
  });

  test("months and years are whole", () => {
    expect(periodOf("month", TODAY, 0)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(periodOf("month", "2027-03-31", -1)).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(periodOf("year", TODAY, -1)).toEqual({ from: "2025-01-01", to: "2025-12-31" });
  });

  test("each one has a name", () => {
    expect(periodTitle("week", periodOf("week", TODAY, 0), TODAY, "es", t)).toBe("Esta semana");
    expect(periodTitle("week", periodOf("week", TODAY, -1), TODAY, "es", t)).toBe("21–27 dic 2026");
    expect(periodTitle("month", periodOf("month", TODAY, 0), TODAY, "es", t)).toBe("Diciembre de 2026");
    expect(periodTitle("year", periodOf("year", TODAY, 0), TODAY, "es", t)).toBe("2026");
  });
});

test("there is a bar for every day, also for the empty ones", () => {
  const days = [
    { day: "2026-12-26", seconds: 1800 },
    { day: "2026-12-28", seconds: 90 },
  ];
  const month = barsOf("month", periodOf("month", TODAY, 0), days, TODAY, "es");
  expect(month).toHaveLength(31);
  expect(month[25]).toMatchObject({ id: "2026-12-26", label: "26", seconds: 1800, isNow: false });
  expect(month[27]).toMatchObject({ id: "2026-12-28", seconds: 90, isNow: true });
  expect(month[0]!.seconds).toBe(0);
  const week = barsOf("week", periodOf("week", TODAY, 0), days, TODAY, "es");
  expect(week.map(({ label }) => label)).toEqual(["L", "M", "X", "J", "V", "S", "D"]);
  expect(week[0]!.name).toBe("lunes, 28 de diciembre");
});

test("a year is shown by months", () => {
  const days = [
    { day: "2026-11-03", seconds: 600 },
    { day: "2026-11-30", seconds: 600 },
    { day: "2025-11-30", seconds: 600 },
  ];
  const year = barsOf("year", periodOf("year", TODAY, 0), days, TODAY, "es");
  expect(year).toHaveLength(12);
  expect(year[10]).toMatchObject({ id: "2026-11", seconds: 1200, isNow: false });
  expect(year[11]).toMatchObject({ seconds: 0, isNow: true, name: "diciembre de 2026" });
});

test("totals add up time, chapters, works and speed", () => {
  const sessions = [
    session("a", { finished: true }),
    session("b", { finished: true, chapterId: "c2", seconds: 300, words: 1150 }),
    session("c", { seconds: 600, words: 0, workKind: "manga", pages: 30 }),
  ];
  const finished = [
    { workId: "w1", finishedAt: new Date(2026, 11, 28, 23).toISOString() },
    { workId: "w1", finishedAt: new Date(2026, 10, 28).toISOString() },
  ];
  expect(totalsOf(sessions, finished, periodOf("month", TODAY, 0))).toEqual({
    seconds: 1500,
    chapters: 2,
    works: 1,
    wordsPerMinute: 230,
  });
  expect(totalsOf([], [], periodOf("month", TODAY, 0)).wordsPerMinute).toBeNull();
});

test("what is read is shared out by kinds, the most read first", () => {
  const sessions = [
    session("a", { seconds: 300, workKind: "manga" }),
    session("b", { seconds: 600 }),
    session("c", { seconds: 300 }),
  ];
  expect(kindShares(sessions)).toEqual([
    { kind: "novel", share: 0.75, seconds: 900 },
    { kind: "manga", share: 0.25, seconds: 300 },
  ]);
});

test("the history puts together what was read of a work in a day", () => {
  const history = historyByDay([
    session("d", { chapterId: "c3", chapterNumber: "3", updatedAt: `${TODAY}T09:00:00.000Z` }),
    session("c", { workId: "w2", workTitle: "Orsa" }),
    session("b", { chapterId: "c2", chapterNumber: "2" }),
    session("a", { day: "2026-12-27" }),
  ]);
  expect(history.map(({ day, seconds }) => [day, seconds])).toEqual([
    ["2026-12-28", 1800],
    ["2026-12-27", 600],
  ]);
  expect(history[0]!.items).toMatchObject([
    { workId: "w1", seconds: 1200, chapterId: "c3", chapters: ["2", "3"], at: `${TODAY}T09:00:00.000Z` },
    { workId: "w2", seconds: 600, chapters: ["1"] },
  ]);
});

test("chapters are named without making a long list", () => {
  const text = (chapters: string[], fields: object = {}) =>
    chaptersText({ chapters, workChapters: 20, finished: false, ...fields }, "es", t);
  expect(text(["57"])).toBe("Cap. 57");
  expect(text(["11", "12"])).toBe("Caps. 11 y 12");
  expect(text(["1", "2", "3", "4"])).toBe("4 capítulos");
  expect(text(["1"], { workChapters: 1 })).toBeNull();
  expect(text(["1"], { workChapters: 1, finished: true })).toBe("Obra completa");
});

test("days have the name that anyone would give them", () => {
  const name = (day: string) => dayTitle(day, TODAY, "es", t);
  expect(name("2026-12-28")).toBe("Hoy");
  expect(name("2026-12-27")).toBe("Ayer");
  expect(name("2026-12-26")).toBe("Sábado 26");
  expect(name("2026-11-03")).toBe("3 de noviembre");
  expect(name("2025-11-03")).toBe("3 de noviembre de 2025");
});

test("the streak counts back from today, or from yesterday if today is still to be read", () => {
  const days = (...list: string[]) => list.map((day) => ({ day, seconds: 600 }));
  expect(streakOf(days("2026-12-26", "2026-12-27", "2026-12-28"), TODAY, 0)).toBe(3);
  expect(streakOf(days("2026-12-26", "2026-12-27"), TODAY, 0)).toBe(2);
  expect(streakOf(days("2026-12-25", "2026-12-26"), TODAY, 0)).toBe(0);
  expect(streakOf(days("2026-12-27", "2026-12-28"), TODAY, 30)).toBe(0);
});

test("the week tells the days with the goal reached", () => {
  const week = weekOf([{ day: "2026-12-28", seconds: 1800 }], "2026-12-30", 30, "es");
  expect(week).toHaveLength(7);
  expect(week[0]).toMatchObject({ label: "L", isDone: true, isToday: false });
  expect(week[2]).toMatchObject({ label: "X", isDone: false, isToday: true });
});

test("a reading is told by its dates and its time, without the one before it", () => {
  const sessions = [
    session("c", {
      startedAt: "2026-12-28T10:00:00.000Z",
      updatedAt: "2026-12-28T11:00:00.000Z",
      seconds: 3600,
    }),
    session("b", {
      startedAt: "2026-11-03T10:00:00.000Z",
      updatedAt: "2026-11-03T10:30:00.000Z",
      seconds: 1800,
    }),
    session("a", {
      startedAt: "2026-10-01T10:00:00.000Z",
      updatedAt: "2026-10-01T11:00:00.000Z",
      seconds: 900,
    }),
  ];
  expect(readingOf(sessions, "2026-10-02T00:00:00.000Z")).toEqual({
    from: "2026-11-03T10:00:00.000Z",
    to: "2026-12-28T11:00:00.000Z",
    seconds: 5400,
  });
  expect(readingOf(sessions, null)?.seconds).toBe(6300);
  expect(readingOf([], null)).toBeNull();
});

test("dates say the year only when it is another one", () => {
  const dates = (from: string, to: string) =>
    datesText(`${from}T12:00:00.000Z`, `${to}T12:00:00.000Z`, "2026-12-28", "es").replace(/\s/g, " ");
  expect(dates("2026-12-28", "2026-12-28")).toBe("28 de diciembre");
  expect(dates("2026-11-03", "2026-12-28")).toMatch(/^3 de noviembre\W+28 de diciembre$/);
  expect(dates("2025-12-28", "2026-01-02")).toMatch(/2025\W+2 de enero de 2026$/);
});
