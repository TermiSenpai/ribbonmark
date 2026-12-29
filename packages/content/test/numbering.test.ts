import { expect, test } from "vitest";
import { numberChapters, saysItsNumber } from "../src/index.ts";

test("a title that repeats the number of its chapter loses it", () => {
  expect(numberChapters(["Capítulo 1: La sal", "Capítulo 2. El faro", "CAPÍTULO III", "4 - Fin"])).toEqual({
    first: 1,
    titles: ["La sal", "El faro", null, "Fin"],
  });
  expect(numberChapters(["Chapter 1", "Chapter 2"])).toEqual({ first: 1, titles: [null, null] });
});

test("a prologue before the first chapter is the 0", () => {
  expect(numberChapters(["Prólogo", "Capítulo 1: La sal", "Capítulo 2: El faro", "Epílogo"])).toEqual({
    first: 0,
    titles: ["Prólogo", "La sal", "El faro", "Epílogo"],
  });
});

test("when the numbers do not follow the order, the titles stay as they are", () => {
  const interlude = ["Capítulo 1: La sal", "Interludio", "Capítulo 2: El faro"];
  expect(numberChapters(interlude)).toEqual({ first: 1, titles: interlude });
  const front = ["Dedicatoria", "Prólogo", "Capítulo 1: La sal", "Capítulo 2: El faro"];
  expect(numberChapters(front)).toEqual({ first: 1, titles: front });
});

test("most of the numbers are enough to know that what goes before is the 0, and no title is lost", () => {
  const broken = ["Portada", "Capítulo 1", "Capítulo 2: La sal", "Capítulo 3", "Capítulo 2: Otra vez"];
  expect(numberChapters(broken)).toEqual({ first: 0, titles: broken });
  // Half of them is not most of them.
  const half = ["Portada", "Capítulo 1", "Capítulo 7"];
  expect(numberChapters(half)).toEqual({ first: 1, titles: half });
  // In a work that already has chapters the place is the one that follows.
  expect(numberChapters(broken, 13)).toEqual({ first: 13, titles: broken });
});

test("numbers that are part of a title are not touched", () => {
  for (const titles of [
    ["1984"],
    ["1. La sal"],
    ["2 hermanas", "3 amigos"],
    ["Mil", null],
    ["Vi el mar"],
    [],
  ]) {
    expect(numberChapters(titles)).toEqual({ first: 1, titles });
  }
  expect(numberChapters(["Capítulo 1: La sal"])).toEqual({ first: 1, titles: ["La sal"] });
});

test("in a work that already has chapters, the numbers go on from the last one", () => {
  expect(numberChapters(["Capítulo 13: La sal", "Capítulo 14"], 13)).toEqual({
    first: 13,
    titles: ["La sal", null],
  });
  expect(numberChapters(["Capítulo 1: La sal"], 13)).toEqual({ first: 13, titles: ["Capítulo 1: La sal"] });
});

test("a title can say its number by itself", () => {
  for (const title of [
    "Capítulo 1",
    "Capítulo 3: La sal",
    " CAPÍTULO III ",
    "Cap. 4 - Fin",
    "Chapter 12 The salt",
  ]) {
    expect(saysItsNumber(title), title).toBe(true);
  }
  for (const title of [
    "La sal",
    "1984",
    "3 amigos",
    "Capítulo final",
    "Capítulo 1, segunda parte",
    "Chi",
    "Capi",
  ]) {
    expect(saysItsNumber(title), title).toBe(false);
  }
});

test("a word that starts like «chapter» and ends in Roman numerals is a title", () => {
  expect(numberChapters(["Chi"])).toEqual({ first: 1, titles: ["Chi"] });
  expect(numberChapters(["Cap.III"])).toEqual({ first: 1, titles: ["Cap.III"] });
  expect(numberChapters(["Cap.I", "Cap.II"])).toEqual({ first: 1, titles: [null, null] });
});
