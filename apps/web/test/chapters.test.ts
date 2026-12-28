import { expect, test } from "vitest";
import { chapterByNumber, chaptersAround } from "../src/connectors/chapters.ts";
import { aChapter } from "./helpers.ts";

const many = Array.from({ length: 100 }, (_, index) => aChapter(`${index + 1}`));
const range = (nextId?: string) => {
  const shown = chaptersAround(many, nextId).map(({ id }) => id);
  return [shown[0], shown.at(-1), shown.length];
};

test("a long work opens around the chapter that comes next", () => {
  expect(range("50")).toEqual(["46", "57", 12]);
  expect(range("2")).toEqual(["1", "12", 12]);
  expect(range("100")).toEqual(["89", "100", 12]);
  expect(range(undefined)).toEqual(["1", "12", 12]);
  expect(chaptersAround(many.slice(0, 30), "2")).toHaveLength(30);
});

test("a chapter is found by its number, however it is written", () => {
  const chapters = [aChapter("1"), aChapter("10.5"), aChapter("Epílogo")];
  expect(chapterByNumber(chapters, " 01 ")?.id).toBe("1");
  expect(chapterByNumber(chapters, "10,5")?.id).toBe("10.5");
  expect(chapterByNumber(chapters, "epílogo")?.id).toBe("Epílogo");
  expect(chapterByNumber(chapters, "2")).toBeUndefined();
  expect(chapterByNumber(chapters, "")).toBeUndefined();
});
