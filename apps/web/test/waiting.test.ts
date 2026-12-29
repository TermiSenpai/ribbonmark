import type { Chapter, PositionInput, WorkDetail } from "@app/api-contract";
import { expect, test } from "vitest";
import { chapterWith, summaryOf, type Waiting, workWith } from "../src/offline/waiting.ts";
import { aChapter, aReading, aWork } from "./helpers.ts";

const at = (hour: number) => new Date(Date.UTC(2026, 0, 1, hour)).toISOString();
const aDetail = (fields: Partial<WorkDetail> = {}): WorkDetail => ({
  ...aWork("w", { chapterCount: 4 }),
  chapters: ["1", "2", "3", "4"].map((id) => aChapter(id)),
  ...{ warnings: [], review: null, readings: [], excerpt: null, folder: null, files: [] },
  ...fields,
});
const place = (chapterId: string, hour: number, progress = 0.5, finished = false): PositionInput => ({
  locator: {
    chapterId,
    contentRevision: 1,
    chapterProgress: progress,
    target: { type: "block", blockId: "b", charOffset: 0 },
  },
  readAt: at(hour),
  finished,
});
const waiting = (fields: Partial<Waiting>): Waiting => ({ places: [], marks: {}, ...fields });

test("with nothing waiting a work is as the server said", () => {
  const work = aDetail();
  expect(workWith(work, waiting({}))).toBe(work);
});

test("what was read without connection is where the work goes on", () => {
  const work = workWith(aDetail(), waiting({ places: [place("1", 9, 1, true), place("2", 10)] }));
  expect(work.chapters.map(({ progress, finished }) => [progress, finished])).toEqual([
    [1, true],
    [0.5, false],
    [0, false],
    [0, false],
  ]);
  expect(work.reading).toEqual({
    ...{ chapterId: "2", chapterNumber: "2", chapterTitle: null, chapterProgress: 0.5 },
    ...{ chapterFinished: false, workProgress: 0.375, readAt: at(10) },
  });
  expect(work.next).toEqual({ id: "2", number: "2" });
  expect(work.state).toBe("reading");
});

test("what the server knows of a later moment is not hidden", () => {
  const chapters = ["1", "2", "3"].map((id) => aChapter(id, { progress: id === "3" ? 0.8 : 0 }));
  const work = aDetail({ chapters, reading: aReading({ chapterId: "3", readAt: at(12) }), state: "reading" });
  const result = workWith(work, waiting({ places: [place("1", 10)] }));
  expect(result.reading?.chapterId).toBe("3");
  expect(result.chapters[0]?.progress).toBe(0.5);
  const older = workWith(work, waiting({ places: [place("3", 10, 0.2)] }));
  expect(older.chapters[2]?.progress).toBe(0.8);
});

test("chapters marked as read count, and with all of them the work is finished", () => {
  const all = Object.fromEntries(["1", "2", "3", "4"].map((id) => [id, { value: true, at: at(10) }]));
  const work = workWith(aDetail(), waiting({ marks: all }));
  expect(work).toMatchObject({ state: "finished", next: null });
  expect(work.reading).toMatchObject({ chapterId: "4", chapterFinished: true, workProgress: 1 });
});

test("a work marked as not read goes back to the beginning", () => {
  const chapters = [aChapter("1", { progress: 1, finished: true }), aChapter("2", { progress: 0.3 })];
  const work = aDetail({ chapters, reading: aReading({ chapterId: "2", readAt: at(9) }), state: "reading" });
  const marks = { 1: { value: false, at: at(10) }, 2: { value: false, at: at(10) } };
  expect(workWith(work, waiting({ marks }))).toMatchObject({
    state: "pending",
    reading: null,
    next: { id: "1" },
  });
  // It was opened again afterwards.
  const again = workWith(work, waiting({ marks, places: [place("1", 11, 0.1)] }));
  expect(again.chapters[0]).toMatchObject({ progress: 0.1, finished: false });
  expect(again.reading?.chapterId).toBe("1");
});

test("the state that was chosen holds until something is read", () => {
  const work = aDetail({ reading: aReading({ chapterId: "1", readAt: at(9) }), state: "reading" });
  const state = { value: "paused", at: at(10) } as const;
  expect(workWith(work, waiting({ state })).state).toBe("paused");
  expect(workWith(work, waiting({ state, places: [place("1", 11)] })).state).toBe("reading");
  const paused = { ...work, state: "paused" as const };
  expect(workWith(paused, waiting({ state: { value: null, at: at(10) } })).state).toBe("reading");
  expect(workWith(paused, waiting({ places: [place("1", 11)] })).state).toBe("reading");
});

test("a review waits as it was written, or as nothing if it was taken away", () => {
  const work = aDetail({ review: { rating: 3, text: "" }, rating: 3 });
  const review = { value: { rating: 5, text: "Gran final." }, at: at(10) };
  expect(workWith(work, waiting({ review }))).toMatchObject({ rating: 5, review: { text: "Gran final." } });
  const nothing = { value: { rating: null, text: "" }, at: at(10) };
  expect(workWith(work, waiting({ review: nothing }))).toMatchObject({ rating: null, review: null });
});

test("a new chapter that was opened is no longer announced", () => {
  const work = aDetail({ newChapters: [aChapter("4", { isNew: true }), aChapter("3", { isNew: true })] });
  const result = workWith(work, waiting({ places: [place("4", 10)] }));
  expect(result.newChapters.map(({ id }) => id)).toEqual(["3"]);
});

test("in a list a work only has what the list shows", () => {
  expect(Object.keys(summaryOf(aDetail())).sort()).toEqual(Object.keys(aWork("w")).sort());
});

test("a chapter marked as not read opens at its beginning", () => {
  const chapter = { id: "1", resetAt: null, position: { ...place("1", 9), finished: true } } as Chapter;
  const mark = { value: false, at: at(10) };
  expect(chapterWith(chapter, mark)).toMatchObject({ position: null, resetAt: at(10) });
  expect(chapterWith(chapter, { value: false, at: at(8) })).toBe(chapter);
  expect(chapterWith(chapter, undefined)).toBe(chapter);
  const unfinished = { ...chapter, position: place("1", 9) } as Chapter;
  expect(chapterWith(unfinished, { value: true, at: at(10) }).position?.finished).toBe(true);
});
