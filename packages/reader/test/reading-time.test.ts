import { expect, test } from "vitest";
import { ReadingCredit } from "../src/reading-time.ts";

test("reading to the end counts; jumping there does not", () => {
  const read = new ReadingCredit(2300);
  read.startAt(0);
  read.tick(140);
  expect(read.isEarned()).toBe(false);
  read.tick(20);
  expect(read.isEarned()).toBe(true);

  read.startAt(0.99);
  expect(read.isEarned()).toBe(false);
});

test("opening a chapter near its end only asks for what was left", () => {
  const read = new ReadingCredit(2300);
  read.startAt(0.95);
  read.tick(8);
  expect(read.isEarned()).toBe(true);
});
