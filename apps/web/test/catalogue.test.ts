import type { WorkSummary } from "@app/api-contract";
import { expect, test } from "vitest";
import {
  builtInLists,
  chapterToContinue,
  facetsOf,
  featuredOf,
  filterOf,
  groupSeries,
  matches,
  nextInSeries,
  readSearch,
  searchOf,
  searchWorks,
  sortWorks,
  updatesByDay,
  worksOfList,
} from "../src/connectors/catalogue.ts";
import { aChapter, aReading, aWork } from "./helpers.ts";

const ids = (works: readonly WorkSummary[]) => works.map(({ id }) => id);
const now = new Date(2026, 5, 20, 18, 0);
const at = (day: number, hour = 12) => new Date(2026, 5, day, hour).toISOString();

test("inside a filter any value is enough, and every filter has to be met", () => {
  const work = aWork("a", { kind: "manga", genres: ["Misterio", "Drama"], authors: ["Inés"] });
  expect(matches(work, {})).toBe(true);
  expect(matches(work, { kinds: ["novel", "manga"], genres: ["Drama"] })).toBe(true);
  expect(matches(work, { kinds: ["manga"], genres: ["Terror"] })).toBe(false);
  expect(matches(work, { kinds: [] })).toBe(true);
});

test("animations count as images, and the time is the one of the whole work", () => {
  const work = aWork("a", {
    words: 230 * 60,
    media: { images: 0, animations: 1, videos: 0, audios: 0 },
  });
  expect(matches(work, { media: ["images"] })).toBe(true);
  expect(matches(work, { media: ["audios"] })).toBe(false);
  expect(matches(work, { maxMinutes: 60 })).toBe(true);
  expect(matches(work, { maxMinutes: 59 })).toBe(false);
});

test("works can be told by what whoever reads them thought", () => {
  const works = [aWork("a", { rating: 3 }), aWork("b"), aWork("c", { rating: 5 })];
  expect(ids(works.filter((work) => matches(work, { minRating: 4 })))).toEqual(["c"]);
  expect(ids(sortWorks(works, "rating", "es"))).toEqual(["c", "a", "b"]);
  expect(readSearch({ rating: "4", sort: "rating" })).toEqual({ rating: 4, sort: "rating" });
  expect(readSearch({ rating: "9" })).toEqual({});
  expect(filterOf({ rating: 4 })).toEqual({ minRating: 4 });
  expect(searchOf({ minRating: 4 })).toEqual({ rating: 4 });
});

test("each order has its rule, and works never opened go last by reading", () => {
  const works = [
    aWork("a", { title: "Órbita", authors: ["Zoe"], words: 10, addedAt: at(3) }),
    aWork("b", {
      title: "nido",
      authors: ["Ana"],
      words: 30,
      addedAt: at(1),
      reading: aReading({ readAt: at(9) }),
    }),
    aWork("c", {
      title: "Pan 10",
      words: 20,
      addedAt: at(2),
      reading: aReading({ readAt: at(8), workProgress: 0.9 }),
    }),
    aWork("d", { title: "Pan 9", authors: ["Ana"], words: 20, addedAt: at(4) }),
  ];
  const by = (sort: Parameters<typeof sortWorks>[1]) => ids(sortWorks(works, sort, "es")).join("");
  expect(by("recent")).toBe("bcda");
  expect(by("added")).toBe("dacb");
  expect(by("title")).toBe("badc");
  expect(by("author")).toBe("bdac");
  expect(by("progress")).toBe("cbad");
  expect(by("length")).toBe("adcb");
});

test("the address keeps only filters that exist", () => {
  expect(
    readSearch({ state: "reading", kind: ["novel"], genre: "Drama", view: "table", sort: "title" }),
  ).toEqual({
    state: "reading",
    kind: ["novel"],
    genre: ["Drama"],
    view: "table",
    sort: "title",
  });
  expect(
    readSearch({ state: "x", view: 3, sort: null, kind: [], media: ["audios", "smells"], minutes: "60" }),
  ).toEqual({ media: ["audios"], minutes: 60 });
});

test("the values to filter by come with how many works have them, the most common first", () => {
  const facets = facetsOf([
    aWork("a", { genres: ["Drama", "Misterio"], authors: ["Inés"] }),
    aWork("b", { genres: ["Misterio"], kind: "manga" }),
  ]);
  expect(facets.genres).toEqual([
    { value: "Misterio", count: 2 },
    { value: "Drama", count: 1 },
  ]);
  expect(facets.kinds.map(({ value }) => value)).toEqual(["manga", "novel"]);
});

test("a work is found by its names, authors, series and tags, without accents", () => {
  const works = [
    aWork("tag", { title: "Las mareas", tags: ["faros"] }),
    aWork("inside", { title: "El último faro" }),
    aWork("start", { title: "Faro de sal" }),
    aWork("original", { title: "La torre", originalTitle: "Fáro" }),
    aWork("none", { title: "Nada" }),
  ];
  expect(searchWorks(works, "FARO").map(({ work }) => work.id)).toEqual([
    "start",
    "inside",
    "original",
    "tag",
  ]);
  expect(searchWorks(works, "faro").at(-1)?.tag).toBe("faros");
  expect(searchWorks(works, "faro sal").map(({ work }) => work.id)).toEqual(["start"]);
  expect(searchWorks(works, "  ")).toEqual([]);
});

test("a list by hand keeps its order and an automatic one follows its rules", () => {
  const works = [aWork("a"), aWork("b", { kind: "manga" }), aWork("c")];
  expect(ids(worksOfList({ id: "1", name: "", rules: null, workIds: ["c", "gone", "a"] }, works))).toEqual([
    "c",
    "a",
  ]);
  expect(ids(worksOfList({ id: "1", name: "", rules: { kinds: ["manga"] }, workIds: [] }, works))).toEqual([
    "b",
  ]);
});

test("the lists that are always there", () => {
  const works = [
    aWork("almost", { state: "reading", reading: aReading({ workProgress: 0.86 }) }),
    aWork("done", { state: "finished", reading: aReading({ workProgress: 1 }) }),
    aWork("short", { words: 5000 }),
    aWork("stalled", { state: "paused", reading: aReading({ readAt: at(1) }) }),
    aWork("resting", { state: "paused", reading: aReading({ readAt: at(19) }) }),
  ];
  const later = new Date(2026, 6, 5);
  const of = (id: "almost" | "short" | "stalled") =>
    ids(works.filter((work) => builtInLists[id](work, later)));
  expect(of("almost")).toEqual(["almost"]);
  expect(of("short")).toEqual(["short"]);
  expect(of("stalled")).toEqual(["stalled"]);
});

test("a series shown as one work takes the place of its first book", () => {
  const works = [
    aWork("a"),
    aWork("two", { series: "Costa", seriesNumber: 2 }),
    aWork("b"),
    aWork("one", { series: "Costa", seriesNumber: 1 }),
    aWork("alone", { series: "Otra", seriesNumber: 1 }),
  ];
  const shown = groupSeries(works, ["Costa", "Otra"]);
  expect(
    shown.map((entry) => (entry.type === "series" ? entry.works.map(({ id }) => id) : entry.work.id)),
  ).toEqual(["a", ["one", "two"], "b", "alone"]);
  expect(groupSeries(works, [])).toHaveLength(5);
});

test("the next book of a series is the one that follows and is not finished", () => {
  const works = [
    aWork("three", { series: "Costa", seriesNumber: 3 }),
    aWork("one", { series: "Costa", seriesNumber: 1, state: "finished" }),
    aWork("two", { series: "Costa", seriesNumber: 2, state: "finished" }),
  ];
  expect(nextInSeries(works[1]!, works)?.id).toBe("three");
  expect(nextInSeries(works[0]!, works)).toBeUndefined();
  expect(nextInSeries(aWork("x"), works)).toBeUndefined();
});

test("new chapters are grouped by the day they arrived, and what was seen stays without the mark", () => {
  const works = [
    aWork("old", { newChapters: [aChapter("1", { addedAt: at(2) })] }),
    aWork("yesterday", {
      newChapters: [aChapter("2", { addedAt: at(19, 23) }), aChapter("1", { addedAt: at(1) })],
    }),
    aWork("today", { newChapters: [aChapter("9", { addedAt: at(20, 1) })] }),
    aWork("week", { newChapters: [aChapter("9", { addedAt: at(15) })] }),
    aWork("none"),
    aWork("dropped", { state: "dropped", newChapters: [aChapter("9", { addedAt: at(20, 1) })] }),
  ];
  const groups = updatesByDay(works, at(20, 0), now);
  expect(groups.map(({ day, items }) => [day, items.map(({ work }) => work.id)])).toEqual([
    ["today", ["today"]],
    ["yesterday", ["yesterday"]],
    ["week", ["week"]],
    ["earlier", ["old"]],
  ]);
  expect(groups.flatMap(({ items }) => items.map(({ isNew }) => isNew))).toEqual([true, false, false, false]);
});

test("the carousel opens with what is being read, then the next book of a series and what is waiting", () => {
  const read = (readAt: string, workProgress = 0.4) => aReading({ readAt, workProgress });
  const works = [
    aWork("old", { state: "reading", reading: read("2026-01-01T00:00:00.000Z") }),
    aWork("last", { state: "reading", reading: read("2026-02-01T00:00:00.000Z") }),
    aWork("one", {
      state: "finished",
      series: "S",
      seriesNumber: 1,
      reading: read("2026-01-20T00:00:00.000Z", 1),
    }),
    aWork("two", { series: "S", seriesNumber: 2, addedAt: "2025-01-01T00:00:00.000Z" }),
    aWork("fresh", { addedAt: "2026-02-02T00:00:00.000Z" }),
    aWork("waiting", { addedAt: "2026-01-02T00:00:00.000Z" }),
    aWork("left", { state: "dropped" }),
  ];
  expect(ids(featuredOf(works))).toEqual(["last", "two", "fresh", "waiting", "old"]);
});

test("with everything read, the last work read is still there", () => {
  const done = (id: string, readAt: string) =>
    aWork(id, { state: "finished", reading: aReading({ readAt }) });
  const works = [done("a", "2026-01-01T00:00:00.000Z"), done("b", "2026-02-01T00:00:00.000Z")];
  expect(ids(featuredOf(works))).toEqual(["b"]);
  expect(ids(featuredOf([]))).toEqual([]);
});

test("opening the app where it was left is opening the last chapter that was being read", () => {
  const read = (id: string, day: number, fields: Partial<WorkSummary> = {}) =>
    aWork(id, { state: "reading", reading: aReading({ readAt: at(day) }), ...fields });
  expect(chapterToContinue([read("a", 3), read("b", 5), read("c", 9, { next: null })])).toBe("b-1");
  expect(chapterToContinue([read("a", 3), read("d", 8, { state: "dropped" })])).toBe("a-1");
  expect(chapterToContinue([aWork("a")])).toBeNull();
});
