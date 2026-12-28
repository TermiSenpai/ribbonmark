import { afterEach, expect, test } from "vitest";
import { minutesLeft, minutesOf, setReadingSpeed } from "../src/connectors/speed.ts";

const unknown = { wordsPerMinute: null, pagesPerMinute: null };
afterEach(() => setReadingSpeed(unknown));

test("without knowing the speed, an average one is used", () => {
  expect(minutesOf({ words: 2300, pages: 0 })).toBe(10);
  expect(minutesOf({ words: 0, pages: 23 })).toBeCloseTo(4);
});

test("time follows the speed of whoever reads", () => {
  setReadingSpeed({ wordsPerMinute: 115, pagesPerMinute: 2 });
  expect(minutesOf({ words: 2300, pages: 0 })).toBe(20);
  expect(minutesOf({ words: 0, pages: 24 })).toBe(12);
  setReadingSpeed({ wordsPerMinute: 115, pagesPerMinute: null });
  expect(minutesOf({ words: 0, pages: 23 })).toBeCloseTo(4);
});

test("a speed that nobody has is not believed", () => {
  setReadingSpeed({ wordsPerMinute: 4, pagesPerMinute: 900 });
  expect(minutesOf({ words: 800, pages: 0 })).toBe(10);
  expect(minutesOf({ words: 0, pages: 300 })).toBe(10);
});

test("what is left of a chapter never shows zero before its end", () => {
  expect(minutesLeft({ words: 2300, pages: 0 }, 0.5)).toBe(5);
  expect(minutesLeft({ words: 2300, pages: 0 }, 0.99)).toBe(1);
  expect(minutesLeft({ words: 2300, pages: 0 }, 1)).toBe(0);
});
