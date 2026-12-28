import { expect, test } from "vitest";
import { chapterFilesInOrder, parseWork } from "../src/index.ts";

test("a complete work file", () => {
  const { work, warnings } = parseWork(`
title: "La sal"
authors: [Inés Valcárcel]
language: es
kind: novel
status: ongoing
synopsis: "Un faro."
genres: [fantasía]
tags: [mar]
contentWarnings: [muerte]
originalTitle: The salt
series: La costa sin mar
seriesNumber: 1.5
year: 2026
ageRating: +12
`);
  expect(warnings).toEqual([]);
  expect(work).toEqual({
    title: "La sal",
    authors: ["Inés Valcárcel"],
    language: "es",
    kind: "novel",
    readingProfile: "flow",
    readingDirection: "ltr",
    status: "ongoing",
    synopsis: "Un faro.",
    genres: ["fantasía"],
    tags: ["mar"],
    contentWarnings: ["muerte"],
    originalTitle: "The salt",
    series: "La costa sin mar",
    seriesNumber: 1.5,
    year: 2026,
    ageRating: "12",
  });
});

test("a manga is read in pages and from right to left, unless it says something else", () => {
  expect(parseWork("kind: manga").work).toMatchObject({ readingProfile: "paged", readingDirection: "rtl" });
  expect(parseWork("kind: webtoon").work).toMatchObject({ readingProfile: "strip", readingDirection: "ltr" });
  const own = parseWork("kind: manga\nreadingProfile: strip\nreadingDirection: ltr").work;
  expect(own).toMatchObject({ readingProfile: "strip", readingDirection: "ltr" });
});

test("missing fields get defaults", () => {
  const { work } = parseWork("title: Sola");
  expect(work).toMatchObject({ title: "Sola", authors: [], language: "es", kind: "novel", synopsis: "" });
});

test("a broken file does not stop the import", () => {
  const { work, warnings } = parseWork('title: "sin cerrar\nauthors: [');
  expect(work.title).toBeNull();
  expect(warnings).toEqual([{ code: "work.unreadable" }]);
});

test("a wrong value is ignored and reported, keeping the rest", () => {
  const { work, warnings } = parseWork("title: Sola\nkind: nave\nauthors: Ana");
  expect(work).toMatchObject({ title: "Sola", kind: "novel", authors: ["Ana"] });
  expect(warnings).toEqual([{ code: "work.invalidField", detail: "kind" }]);
});

test("chapters follow their number, not the alphabet", () => {
  expect(
    chapterFilesInOrder(["10-fin.md", "2-b.md", "01-a.md", "work.yaml", "leeme.md", "2.5-extra.md"]),
  ).toEqual([
    { file: "01-a.md", number: "1" },
    { file: "2-b.md", number: "2" },
    { file: "2.5-extra.md", number: "2.5" },
    { file: "10-fin.md", number: "10" },
  ]);
});
