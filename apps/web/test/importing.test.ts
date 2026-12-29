import type { ImportSummary, ImportUnit, ReadChapter, ReadText } from "@app/api-contract";
import { ApiError } from "@app/api-contract";
import { spanish } from "@app/i18n/testing";
import { describe, expect, test, vi } from "vitest";
import { countTexts, importName, importText } from "../src/connectors/imports.ts";
import {
  dataOf,
  destinationsOf,
  joinSelected,
  moveChapter,
  numbered,
  patternFor,
  patternText,
  planOf,
  type Review,
  renameChapter,
  reviewText,
  splitChapter,
  startReview,
  toggleChapter,
  withDestination,
  withoutNoise,
} from "../src/importing/review.ts";
import { FileSender } from "../src/importing/sender.ts";

const { t } = spanish();
const NO_MEDIA = { images: 0, animations: 0, videos: 0, audios: 0 };
const chapter = (title: string | null, words = 100, images = 0): ReadChapter => ({
  title,
  words,
  media: { ...NO_MEDIA, images },
});
const unit = (name: string, chapters: ReadChapter[], fields: Partial<ImportUnit> = {}): ImportUnit => ({
  name,
  error: null,
  format: "epub",
  work: {},
  hasCover: false,
  chapters,
  warnings: [],
  pattern: null,
  matches: 0,
  duplicates: [],
  ...fields,
});
const same = (workId: string, fields = {}) => ({
  workId,
  title: "El faro",
  authors: [],
  coverAssetId: null,
  reason: "title" as const,
  replaceable: true,
  ...fields,
});
const book = unit("faro.epub", [
  chapter("Capítulo 1: La sal", 11),
  chapter("Capítulo 2: La luz", 16, 1),
  chapter("Capítulo 3: El regreso", 9),
]);
const text = (...blocks: [string, string, number][]): ReadText => ({
  title: null,
  blocks: blocks.map(([type, content, words]) => ({ type, text: content, words })),
});
const ids = (review: Review) => review.chapters.map(({ id }) => id);
const plan = (review: Review, units: ImportUnit[]) => {
  const made = planOf(review, units, null);
  if (made.type !== "one") throw new Error("Expected one work");
  return made;
};

describe("where the files go", () => {
  test("a book that is not in the library is a new work", () => {
    expect(destinationsOf([book])).toEqual(["new", "add"]);
    expect(startReview([book]).destination).toBe("new");
  });

  test("one that is already there takes its place, if it can be changed", () => {
    const again = { ...book, duplicates: [same("folder", { replaceable: false }), same("a")] };
    expect(destinationsOf([again])).toEqual(["replace", "new", "add"]);
    expect(startReview([again])).toMatchObject({ destination: "replace", workId: "a" });
    const linked = { ...book, duplicates: [same("folder", { replaceable: false })] };
    expect(startReview([linked]).destination).toBe("new");
  });

  test("several files are a work each, without the ones that failed", () => {
    const units = [
      { ...book, duplicates: [same("a")] },
      unit("roto.epub", [], { error: "import.damaged" }),
      unit("nota.txt", [chapter(null)]),
    ];
    const review = startReview(units);
    expect(destinationsOf(units)).toEqual(["each", "new", "add"]);
    expect(planOf(review, units, null)).toEqual({
      type: "each",
      units: [{ unit: 0, replace: "a" }, { unit: 2 }],
    });
    const other = { ...review, units: { ...review.units, 0: "new" as const, 2: "skip" as const } };
    expect(planOf(other, units, null)).toEqual({ type: "each", units: [{ unit: 0 }] });
  });

  test("new works go to the chosen library, and what is added stays where its work is", () => {
    const units = [unit("uno.txt", [chapter("I")])];
    const review = { ...startReview(units), libraryId: "comics" };
    expect(planOf(review, units, null)).toMatchObject({ type: "one", libraryId: "comics" });
    const added = planOf({ ...review, destination: "add", workId: "a" }, units, null);
    expect(added.libraryId).toBeUndefined();
  });

  test("several files in one work keep their order, without the ones left out", () => {
    const units = [
      unit("a.txt", [chapter("Uno")]),
      unit("b.txt", [chapter("Dos")]),
      unit("c.txt", [chapter("Tres")]),
    ];
    const review = withDestination(
      { ...startReview(units), units: { 0: "new", 1: "skip", 2: "new" } },
      units,
      "new",
    );
    expect(review.chapters.map(({ title }) => title)).toEqual(["Uno", "Tres"]);
    expect(plan(review, units).chapters.map(({ parts }) => parts)).toEqual([
      [{ unit: 0, chapter: 0 }],
      [{ unit: 2, chapter: 0 }],
    ]);
  });
});

describe("reviewing the chapters", () => {
  test("an empty chapter is left out, and the numbers count only the others", () => {
    const units = [unit("x.epub", [chapter(null, 0, 1), chapter(null, 0), chapter("Fin")])];
    const review = startReview(units);
    expect(numbered(review.chapters).map(({ number, title }) => [number, title])).toEqual([
      [1, null],
      [null, null],
      [2, "Fin"],
    ]);
    expect(plan(review, units).chapters).toHaveLength(2);
  });

  test("the number that the titles bring is not written twice", () => {
    const review = startReview([book]);
    expect(numbered(review.chapters)[0]).toEqual({ number: 1, title: "La sal" });
    expect(plan(review, [book])).toMatchObject({
      firstNumber: 1,
      chapters: [{ title: "La sal" }, { title: "La luz" }, { title: "El regreso" }],
    });
    const prologue = [unit("x.epub", [chapter("Prólogo"), chapter("1. Uno"), chapter("2. Dos")])];
    expect(plan(startReview(prologue), prologue)).toMatchObject({
      firstNumber: 0,
      chapters: [{ title: "Prólogo" }, { title: "Uno" }, { title: "Dos" }],
    });
  });

  test("the ones added to a work go on with its numbers", () => {
    const units = [unit("x.epub", [chapter("Capítulo 4"), chapter("Capítulo 5: Fin")])];
    const review = { ...startReview(units), destination: "add" as const, workId: "w", next: 4 };
    expect(plan(review, units)).toMatchObject({
      target: { type: "add", workId: "w" },
      work: null,
      cover: null,
      chapters: [{ title: null }, { title: "Fin" }],
    });
  });

  test("the selected ones are joined where the first is, and can be divided again as they were", () => {
    const start = startReview([book]);
    const [one, two, three] = ids(start) as [string, string, string];
    const joined = joinSelected({ ...start, selected: [three, one] });
    expect(joined.chapters.map(({ title, words }) => [title, words])).toEqual([
      ["Capítulo 1: La sal", 20],
      ["Capítulo 2: La luz", 16],
    ]);
    expect(joined.selected).toEqual([one]);
    expect(plan(joined, [book]).chapters[0]!.parts).toEqual([
      { unit: 0, chapter: 0 },
      { unit: 0, chapter: 2 },
    ]);
    expect(joinSelected({ ...start, selected: [two] })).toEqual({ ...start, selected: [two] });
  });

  test("a chapter is divided at a paragraph, and joining the parts gives it back", () => {
    const start = startReview([book]);
    const [, two] = ids(start) as [string, string];
    const first = text(["paragraph", "Uno.", 6], ["paragraph", "Dos.", 4], ["paragraph", "Tres.", 6]);
    const divided = splitChapter(start, two, reviewText(start.chapters[1]!, [first]), 2);
    expect(divided.chapters.map(({ title, words }) => [title, words])).toEqual([
      ["Capítulo 1: La sal", 11],
      ["Capítulo 2: La luz", 10],
      [null, 6],
      ["Capítulo 3: El regreso", 9],
    ]);
    expect(
      plan(divided, [book])
        .chapters.slice(1, 3)
        .map(({ parts }) => parts),
    ).toEqual([[{ unit: 0, chapter: 1, to: 2 }], [{ unit: 0, chapter: 1, from: 2 }]]);
    const parts = divided.chapters.slice(1, 3).map(({ id }) => id);
    const back = joinSelected({ ...divided, selected: parts });
    expect(plan(back, [book]).chapters[1]!.parts).toEqual([{ unit: 0, chapter: 1 }]);
  });

  test("dividing at a title makes it the one of the new chapter", () => {
    const start = startReview([book]);
    const [one] = ids(start) as [string];
    const content = text(["paragraph", "Uno.", 6], ["heading", "La noche", 2], ["paragraph", "Dos.", 3]);
    const divided = splitChapter(start, one, reviewText(start.chapters[0]!, [content]), 1);
    expect(divided.chapters[1]).toMatchObject({ title: "La noche", words: 3 });
    // The title is not repeated in the text.
    expect(plan(divided, [book]).chapters[1]!.parts).toEqual([{ unit: 0, chapter: 0, from: 2 }]);
    // Joined again, nothing of the text is missing.
    const back = joinSelected({ ...divided, selected: divided.chapters.slice(0, 2).map(({ id }) => id) });
    expect(plan(back, [book]).chapters[0]!.parts).toEqual([{ unit: 0, chapter: 0 }]);
  });

  test("a chapter made of several is divided inside the right one", () => {
    const start = startReview([book]);
    const joined = joinSelected({ ...start, selected: ids(start).slice(0, 2) });
    const texts = [
      text(["paragraph", "a", 1], ["paragraph", "b", 1]),
      text(["paragraph", "c", 1], ["paragraph", "d", 1]),
    ];
    const content = reviewText(joined.chapters[0]!, texts);
    expect(content.map((block) => block.text)).toEqual(["a", "b", "c", "d"]);
    const cut = (at: number) =>
      plan(splitChapter(joined, joined.chapters[0]!.id, content, at), [book])
        .chapters.slice(0, 2)
        .map(({ parts }) => parts);
    expect(cut(3)).toEqual([
      [
        { unit: 0, chapter: 0 },
        { unit: 0, chapter: 1, to: 1 },
      ],
      [{ unit: 0, chapter: 1, from: 1 }],
    ]);
    // Between two of them, each one stays whole.
    expect(cut(2)).toEqual([[{ unit: 0, chapter: 0 }], [{ unit: 0, chapter: 1 }]]);
  });

  test("chapters are renamed, left out and moved", () => {
    const start = startReview([book]);
    const [one, two, three] = ids(start) as [string, string, string];
    const review = toggleChapter(
      moveChapter(renameChapter(start, two, "  Otra luz "), three, 0),
      [one],
      false,
    );
    expect(plan(review, [book]).chapters.map(({ title }) => title)).toEqual([
      "Capítulo 3: El regreso",
      "Otra luz",
    ]);
    expect(planOf(renameChapter(start, one, "   "), [book], null)).toMatchObject({
      chapters: [{ title: null }, { title: "La luz" }, { title: "El regreso" }],
    });
  });
});

test("the data of the work are the ones of its files, and its name if they say nothing", () => {
  const units = [
    unit("La sal/01-uno.md", [chapter("Uno")]),
    unit("b.epub", [chapter("Dos")], {
      work: { title: "La sal", authors: ["Ana"], year: 2020 },
      hasCover: true,
    }),
  ];
  const review = withDestination(startReview(units), units, "new");
  expect(dataOf(review, units, "es")).toMatchObject({
    work: { title: "La sal", authors: ["Ana"], year: 2020, language: "es", kind: "novel" },
    cover: { unit: 1 },
  });
  const alone = [unit("carpeta/mi_novela.final.txt", [chapter(null)])];
  expect(dataOf(startReview(alone), alone, "ca")).toMatchObject({
    work: { title: "mi_novela.final", language: "ca" },
    cover: null,
  });
});

test("the marks of a pattern are written in the language of the interface", () => {
  expect(patternFor(" Día {número}. {título}", t)).toBe("Día {number}. {title}");
  expect(patternFor("Day {number}", t)).toBe("Day {number}");
  expect(patternFor("  ", t)).toBeNull();
  expect(patternText("Día {number}. {title}", t)).toBe("Día {número}. {título}");
});

test("what the system leaves in the folders is not sent", () => {
  const names = [
    "La sal/01.md",
    "La sal/.DS_Store",
    "La sal/.git/config",
    "__MACOSX/x",
    "Thumbs.db",
    "La sal/desktop.ini",
  ];
  expect(withoutNoise(names.map((name) => ({ name }))).map(({ name }) => name)).toEqual(["La sal/01.md"]);
});

describe("the recent imports", () => {
  const work = { id: "faro", title: "El faro", chapters: 4 };
  const recent = (fields: Partial<ImportSummary>): ImportSummary => ({
    id: "1",
    name: "faro.epub",
    others: 0,
    state: "done",
    progress: 1,
    error: null,
    files: 1,
    chapters: 4,
    works: [work],
    updatedAt: "2026-12-28T10:00:00Z",
    ...fields,
  });

  test("are named after the first of their files", () => {
    expect(importName(recent({}), t)).toBe("faro.epub");
    expect(importName(recent({ others: 2 }), t)).toBe("faro.epub y 2 más");
    expect(importName(recent({ name: "" }), t)).toBe("Importación sin archivos");
  });

  test("say how they ended, and when", () => {
    expect(importText(recent({}), "ayer", t)).toBe("«El faro» ya está en tu biblioteca, ayer");
    expect(importText(recent({ works: [work, work] }), "ayer", t)).toBe("2 obras en tu biblioteca, ayer");
    expect(importText(recent({ works: [{ ...work, firstAdded: "8" }] }), "ayer", t)).toBe(
      "4 capítulos añadidos a «El faro», ayer",
    );
    expect(importText(recent({ state: "failed", error: "import.damaged", works: [] }), "ayer", t)).toBe(
      "El archivo está dañado o no es lo que dice ser, ayer",
    );
  });
});

describe("sending the files", () => {
  const file = (name: string, size = 10) => ({ name, file: { size } as File });
  function sender(limit = 100) {
    const waiting = new Map<
      string,
      {
        done: () => void;
        fail: (error: Error) => void;
        progress: (part: number) => void;
        signal: AbortSignal;
      }
    >();
    const remove = vi.fn(async () => undefined);
    const sending = new FileSender({
      send: (name, _file, { onProgress, signal }) =>
        new Promise((resolve, reject) => {
          signal!.addEventListener("abort", () => reject(new ApiError("network")));
          waiting.set(name, {
            done: () => resolve(undefined),
            fail: reject,
            progress: onProgress!,
            signal: signal!,
          });
        }),
      remove,
      limit,
      parallel: 2,
    });
    const rows = () => sending.rows().map(({ name, state }) => [name, state]);
    return { sending, waiting, remove, rows };
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  test("a few go at a time, and the folders are seen whole", async () => {
    const { sending, waiting, rows } = sender();
    sending.add([file("a.epub", 30), file("La sal/01.md", 10), file("La sal/02.md", 30)]);
    expect([...waiting.keys()]).toEqual(["a.epub", "La sal/01.md"]);
    expect(rows()).toEqual([
      ["a.epub", "sending"],
      ["La sal", "sending"],
    ]);
    expect(sending.isBusy()).toBe(true);
    waiting.get("a.epub")!.progress(0.5);
    waiting.get("La sal/01.md")!.done();
    await settle();
    expect(waiting.has("La sal/02.md")).toBe(true);
    expect(sending.rows()).toMatchObject([
      { progress: 0.5, files: 1, size: 30 },
      { progress: 0.25, files: 2, size: 40 },
    ]);
    waiting.get("a.epub")!.done();
    waiting.get("La sal/02.md")!.done();
    await settle();
    expect(rows().map(([, state]) => state)).toEqual(["sent", "sent"]);
    expect(sending.isBusy()).toBe(false);
  });

  test("one that is too big is not even sent, and one that fails can be tried again", async () => {
    const { sending, waiting, rows } = sender();
    sending.add([file("grande.zip", 101), file("a.epub")]);
    expect(waiting.has("grande.zip")).toBe(false);
    waiting.get("a.epub")!.fail(new ApiError("network"));
    await settle();
    expect(sending.rows()).toMatchObject([
      { state: "failed", error: "file.tooLarge" },
      { state: "failed", error: "network" },
    ]);
    sending.retry("a.epub");
    expect(rows()[1]).toEqual(["a.epub", "sending"]);
  });

  test("taking one out stops it, and removes from the server what had arrived", async () => {
    const { sending, waiting, remove, rows } = sender();
    sending.add([file("La sal/01.md"), file("La sal/02.md"), file("b.epub")]);
    waiting.get("La sal/01.md")!.done();
    await settle();
    const { signal } = waiting.get("La sal/02.md")!;
    await sending.takeOut("La sal");
    expect(signal.aborted).toBe(true);
    expect(remove).toHaveBeenCalledWith("La sal");
    expect(rows()).toEqual([["b.epub", "sending"]]);
    // It may have arrived just before it was stopped.
    remove.mockRejectedValueOnce(new ApiError("notFound"));
    await sending.takeOut("b.epub");
    expect(remove).toHaveBeenLastCalledWith("b.epub");
    // One that was never sent has nothing to remove.
    sending.add([file("grande.zip", 101)]);
    await sending.takeOut("grande.zip");
    expect(remove).toHaveBeenCalledTimes(2);
  });

  test("the same file again takes the place of the first", async () => {
    const { sending, waiting } = sender();
    sending.add([file("a.epub", 10)]);
    waiting.get("a.epub")!.done();
    await settle();
    sending.add([file("a.epub", 20)]);
    expect(sending.rows()).toMatchObject([{ name: "a.epub", size: 20, state: "sending" }]);
  });
});

test("pages of pictures do not say that they have no words", () => {
  const none = { images: 0, animations: 0, videos: 0, audios: 0 };
  const texts = (words: number, images: number) =>
    countTexts(
      [
        { words, media: { ...none, images } },
        { words, media: none },
      ],
      "es",
      t,
    );
  expect(texts(0, 4)).toEqual(["4 imágenes"]);
  expect(texts(600, 1)).toEqual(["1200 palabras", "1 imagen"]);
  expect(texts(0, 0)).toEqual([]);
});
