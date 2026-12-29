import { expect, test } from "vitest";
import { Clock } from "../src/offline/clock.ts";
import { memoryStorage } from "./helpers.ts";

const NOON = Date.UTC(2026, 0, 1, 12);
const answer = (time: number) => new Response(null, { headers: { date: new Date(time).toUTCString() } });

test("a clock that is wrong is put right with the one of the server, also after closing", () => {
  const storage = memoryStorage();
  const clock = new Clock(storage, () => NOON);
  clock.learn(answer(NOON - 3_600_000), NOON);
  expect(clock.now().getTime()).toBe(NOON - 3_600_000);
  expect(new Clock(storage, () => NOON + 1000).now().getTime()).toBe(NOON - 3_599_000);
});

test("what the answer takes to arrive is not an error of the clock", () => {
  const clock = new Clock(memoryStorage(), () => NOON);
  clock.learn(answer(NOON - 3000), NOON - 4000);
  expect(clock.now().getTime()).toBe(NOON);
});

test("a clock that is put right is believed again", () => {
  const clock = new Clock(memoryStorage(), () => NOON);
  clock.learn(answer(NOON - 60_000), NOON);
  clock.learn(answer(NOON), NOON);
  clock.learn(new Response(null), NOON);
  expect(clock.now().getTime()).toBe(NOON);
});
