import type { SessionInput } from "@app/api-contract";
import { expect, test, vi } from "vitest";
import { ReadingMeter } from "../src/reading/reading-meter.ts";
import { SessionStore } from "../src/reading/sessions.ts";
import { memoryStorage } from "./helpers.ts";

/** A chapter of 2,300 words, read with a clock that only moves with its ticks. */
function meter(chapter: { words?: number; pages?: number } = {}, start = new Date(2026, 11, 20, 8)) {
  const saved = new Map<string, SessionInput>();
  let now = start.getTime();
  let ids = 0;
  const reading = new ReadingMeter({
    chapter: { id: "c1", words: 2300, pages: 0, ...chapter },
    save: (id, input) => saved.set(id, input),
    createId: () => `s${++ids}`,
    now: () => new Date(now),
  });
  let progress = 0;
  const pass = (seconds: number, busy = false) => {
    for (let second = 0; second < seconds; second++) {
      now += 1000;
      reading.tick(progress, busy);
    }
  };
  /** Goes on to that point, after having looked at the screen for some seconds. */
  const read = (to: number, seconds: number) => {
    pass(seconds - 1);
    progress = to;
    reading.touch();
    pass(1);
  };
  const jump = (to: number) => {
    progress = to;
    reading.touch();
    reading.startAt(to);
  };
  const sessions = () => {
    reading.save();
    return [...saved.values()];
  };
  reading.startAt(0);
  return { reading, pass, read, jump, sessions, saved };
}

test("time and words are counted while reading", () => {
  const { read, sessions } = meter();
  read(0.1, 60);
  read(0.2, 60);
  read(0.3, 60);
  expect(sessions()).toEqual([
    {
      chapterId: "c1",
      day: "2026-12-20",
      startedAt: new Date(2026, 11, 20, 8).toISOString(),
      updatedAt: new Date(2026, 11, 20, 8, 3).toISOString(),
      seconds: 180,
      words: 690,
      pages: 0,
      finished: false,
    },
  ]);
});

test("opening a chapter for a moment is not reading it", () => {
  const { pass, sessions } = meter();
  pass(9);
  expect(sessions()).toEqual([]);
});

test("an open chapter that nobody looks at does not go on counting", () => {
  const { pass, read, sessions } = meter();
  read(0.1, 60);
  pass(3600);
  expect(sessions()[0]!.seconds).toBe(119);
  read(0.2, 100);
  expect(sessions()[0]!.seconds).toBeLessThan(180);
});

test("a long page counts whole when it is turned", () => {
  const { read, sessions } = meter();
  read(0.3, 280);
  expect(sessions()[0]!.seconds).toBe(280);
});

test("what sounds or plays keeps counting", () => {
  const { pass, sessions } = meter();
  pass(1200, true);
  expect(sessions()[0]!.seconds).toBe(1200);
});

test("jumps and fast scrolling are not words read", () => {
  const { read, jump, sessions } = meter({ words: 23_000 });
  read(0.01, 60);
  jump(0.8);
  read(0.81, 60);
  expect(sessions()[0]!.words).toBe(460);
  read(0.99, 2);
  expect(sessions()[0]!.words).toBeLessThan(1500);
});

test("going back a little does not count the same words twice", () => {
  const { read, sessions } = meter();
  read(0.2, 60);
  read(0.1, 5);
  read(0.3, 60);
  expect(sessions()[0]!.words).toBe(690);
});

test("a comic counts pages", () => {
  const { read, sessions } = meter({ words: 0, pages: 20 });
  for (let page = 1; page <= 10; page++) read(page / 20, 12);
  expect(sessions()[0]).toMatchObject({ pages: 10, words: 0, seconds: 120 });
});

test("reading a chapter again to its end counts as another one", () => {
  const { read, sessions } = meter();
  read(0.5, 60);
  read(0.9, 60);
  expect(sessions()[0]!.finished).toBe(false);
  read(1, 60);
  expect(sessions()[0]!.finished).toBe(true);

  const other = meter();
  other.jump(0.98);
  other.read(1, 30);
  expect(other.sessions()[0]!.finished).toBe(false);
  other.reading.finish();
  expect(other.sessions()[0]!.finished).toBe(true);
});

test("after midnight another session begins", () => {
  const { read, sessions } = meter({}, new Date(2026, 11, 20, 23, 59, 0));
  read(0.1, 59);
  read(0.2, 61);
  const [before, after] = sessions();
  expect(before).toMatchObject({ day: "2026-12-20", seconds: 59 });
  expect(after).toMatchObject({ day: "2026-12-21", seconds: 61 });
  expect(before!.words + after!.words).toBe(460);
});

const session = (seconds: number): SessionInput => ({
  chapterId: "c1",
  day: "2026-12-20",
  startedAt: "2026-12-20T08:00:00.000Z",
  updatedAt: "2026-12-20T08:10:00.000Z",
  seconds,
  words: 10,
  pages: 0,
  finished: false,
});

test("a session that could not be sent waits on the device", async () => {
  const storage = memoryStorage();
  const send = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
  const store = new SessionStore(storage, send);
  await store.save("s1", session(60));
  expect(storage.length).toBe(1);
  await new SessionStore(storage, send).sendPending();
  expect(send).toHaveBeenLastCalledWith("s1", session(60), undefined);
  expect(storage.length).toBe(0);
});

test("a session that grew while it was sent is sent again", async () => {
  const storage = memoryStorage();
  let finish = () => {};
  const send = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
  const store = new SessionStore(storage, send);
  const first = store.save("s1", session(60));
  const finishFirst = finish;
  const second = store.save("s1", session(90));
  finishFirst();
  await first;
  expect(storage.length).toBe(1);
  finish();
  await second;
  expect(storage.length).toBe(0);
});

test("a session refused for good is not sent for ever", async () => {
  const { ApiError } = await import("@app/api-contract");
  const storage = memoryStorage();
  const store = new SessionStore(storage, vi.fn().mockRejectedValue(new ApiError("notFound")));
  await store.save("s1", session(60));
  expect(storage.length).toBe(0);
});
