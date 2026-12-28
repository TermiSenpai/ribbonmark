import { expect, test } from "vitest";
import { swipeOf } from "../src/reading/use-swipe.ts";

test("a finger that goes far or fast turns the page to the side it came from", () => {
  expect(swipeOf(-120, 900)).toBe(1);
  expect(swipeOf(120, 900)).toBe(-1);
  expect(swipeOf(-30, 50)).toBe(1);
});

test("a finger that hesitates leaves the page where it was", () => {
  expect(swipeOf(-40, 600)).toBe(0);
  expect(swipeOf(-8, 5)).toBe(0);
  expect(swipeOf(0, 0)).toBe(0);
});

test("what is read from right to left turns the other way round", () => {
  expect(swipeOf(120, 900, "rtl")).toBe(1);
  expect(swipeOf(-120, 900, "rtl")).toBe(-1);
});
