import { documentMedia } from "@app/content";
import { expect, test } from "vitest";
import { type FileTree, type ReadUnit, readTree } from "../src/index.ts";

const tree = (...files: (string | [string, string])[]): FileTree => {
  const known = new Map(files.map((file) => (typeof file === "string" ? [file, ""] : file)));
  return {
    paths: [...known.keys()],
    has: (path) => known.has(path),
    read: async (path) => Buffer.from(known.get(path)!),
  };
};
const work = ([unit]: ReadUnit[]) => {
  if (!unit || "error" in unit) throw new Error(unit?.error ?? "nothing");
  return unit.work;
};
const chapters = (units: ReadUnit[]) =>
  work(units).chapters.map(({ title, document }) => [
    title,
    ...documentMedia(document).map(({ src }) => src),
  ]);
const info = (inside: string) =>
  `<?xml version="1.0"?><ComicInfo xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">${inside}</ComicInfo>`;

test("the pictures of a comic are the pages of a chapter, in the order of their numbers", async () => {
  const units = await readTree(tree("p10.jpg", "p2.jpg", "p1.jpg", "gracias.txt"), "El faro 03.cbz");
  expect(chapters(units)).toEqual([[null, "p1.jpg", "p2.jpg", "p10.jpg"]]);
  expect(work(units)).toMatchObject({
    format: "comic",
    cover: "p1.jpg",
    work: { title: "El faro 03", kind: "comic", readingProfile: "paged", readingDirection: "ltr" },
  });
});

test("the cover goes first, whatever it is called", async () => {
  expect(chapters(await readTree(tree("1.png", "cover.png"), "a.cbz"))).toEqual([
    [null, "cover.png", "1.png"],
  ]);
});

test("every folder is a chapter, whatever holds them all", async () => {
  const units = await readTree(
    tree("Kumo/Cap 10/1.png", "Kumo/Cap 2/2.png", "Kumo/Cap 2/1.png", "Kumo/cover.jpg"),
    "kumo.zip",
  );
  expect(chapters(units)).toEqual([
    ["Cap 2", "Kumo/Cap 2/1.png", "Kumo/Cap 2/2.png"],
    ["Cap 10", "Kumo/Cap 10/1.png"],
  ]);
  expect(work(units).cover).toBe("Kumo/cover.jpg");
});

test("what the comic says about itself", async () => {
  const about = info(`<Title>El último tren</Title><Series>Kumo</Series><Number>12</Number>
    <Summary>Una noche &amp; un tren.</Summary><Writer>H. Sato, Ana Ruiz</Writer><Penciller>H. Sato</Penciller>
    <Genre>Drama, Misterio</Genre><Tags>trenes</Tags><LanguageISO>es-ES</LanguageISO><Year>2024</Year>
    <AgeRating>Mature 17+</AgeRating><Manga>YesAndRightToLeft</Manga>
    <Pages><Page Image="0" Type="Other"/><Page Image="1" Type="FrontCover"/></Pages>`);
  const units = await readTree(tree(["ComicInfo.xml", about], "1.png", "2.png"), "k12.cbz");
  expect(chapters(units)).toEqual([["12. El último tren", "1.png", "2.png"]]);
  expect(work(units)).toMatchObject({
    cover: "2.png",
    work: {
      title: "Kumo",
      kind: "manga",
      readingDirection: "rtl",
      authors: ["H. Sato", "Ana Ruiz"],
      synopsis: "Una noche & un tren.",
      genres: ["Drama", "Misterio"],
      tags: ["trenes"],
      language: "es",
      year: 2024,
      ageRating: "17",
    },
  });
});

test("a volume can say where its chapters begin", async () => {
  const about = info(
    '<Title>Tomo 1</Title><Pages><Page Image="1" Bookmark="1. Uno"/><Page Image="2" Bookmark="2. Dos"/></Pages>',
  );
  expect(
    chapters(await readTree(tree(["ComicInfo.xml", about], "1.png", "2.png", "3.png"), "t.cbz")),
  ).toEqual([
    [null, "1.png"],
    ["1. Uno", "2.png"],
    ["2. Dos", "3.png"],
  ]);
});

test("the pictures that go with a text are not a comic", async () => {
  const units = await readTree(tree(["a.md", "# Uno\n\nHola"], "foto.png"), "");
  expect(units.map((unit) => "work" in unit && unit.work.format)).toEqual(["markdown"]);
});

test("a damaged ComicInfo does not stop the pages", async () => {
  const units = await readTree(
    tree(["ComicInfo.xml", "<ComicInfo><Pages><Page Image='x'"], "1.png"),
    "a.cbz",
  );
  expect(chapters(units)).toEqual([[null, "1.png"]]);
});
