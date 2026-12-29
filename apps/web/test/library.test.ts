import { spanish } from "@app/i18n/testing";
import { expect, test } from "vitest";
import { bylineOf, chapterName, coverOf, readAction, workLine } from "../src/connectors/library.ts";
import { aReading, aWork } from "./helpers.ts";

const { t } = spanish();
const HOUR = 60 * 230;

test("the main button says where it leads", () => {
  const started = { reading: aReading(), state: "reading" as const };
  expect(readAction(aWork("a"), t)).toEqual({ chapterId: "a-1", label: "Empezar a leer" });
  expect(readAction(aWork("a", { ...started, next: { id: "x", number: "12" } }), t)).toEqual({
    chapterId: "x",
    label: "Continuar, capítulo 12",
  });
  expect(readAction(aWork("a", { ...started, chapterCount: 1 }), t)?.label).toBe("Continuar");
  expect(readAction(aWork("a", { ...started, next: null, status: "completed" }), t)).toEqual({
    chapterId: "c",
    label: "Volver a leer",
    startsAgain: true,
  });
  // Up to date is not the end: nobody wants to start hundreds of chapters again because of a button.
  expect(readAction(aWork("a", { ...started, next: null }), t)).toEqual({
    chapterId: "c",
    label: "Volver al capítulo 1",
  });
  expect(readAction(aWork("a", { next: null, chapterCount: 0 }), t)).toBeNull();
});

test("a chapter is called by its place and its title, but never with two numbers", () => {
  const name = (number: string, title: string | null) => chapterName({ number, title }, t);
  expect(name("2", null)).toBe("Capítulo 2");
  expect(name("2", "La sal")).toBe("2. La sal");
  expect(name("2", "Capítulo 1")).toBe("Capítulo 1");
  expect(name("2", "Capítulo 1: La sal")).toBe("Capítulo 1: La sal");
});

test("a work says in a line how it stands", () => {
  const reading = aReading({ workProgress: 0.5 });
  const line = (fields: Parameters<typeof aWork>[1]) => workLine(aWork("a", { words: HOUR, ...fields }), t);
  expect(line({ chapterCount: 18 })).toBe("Novela, 18 capítulos");
  expect(line({ chapterCount: 1, kind: "short-story" })).toBe("Relato, 1 h");
  expect(line({ state: "reading", reading, next: { id: "x", number: "12" } })).toBe("Novela, cap. 12 de 10");
  expect(line({ state: "reading", reading, chapterCount: 1 })).toBe("Novela, quedan 30 min");
  expect(line({ state: "finished", reading, next: null })).toBe("Novela, terminada");
});

test("covers are asked for in the width they are shown at", () => {
  expect(coverOf(aWork("a", { coverAssetId: "x" }))).toMatchObject({
    src: "/api/assets/x/size/640",
    srcSet: expect.stringContaining("/api/assets/x/size/160 160w, "),
  });
  expect(coverOf(aWork("a")).src).toBeUndefined();
});

test("who wrote it, when and its place in the series", () => {
  expect(bylineOf(aWork("a"), t)).toBe("");
  expect(
    bylineOf(aWork("a", { authors: ["Inés", "Teo"], year: 2026, series: "La costa", seriesNumber: 1 }), t),
  ).toBe("Inés, Teo, 2026. Libro 1 de La costa");
  expect(bylineOf(aWork("a", { authors: ["Inés"], series: "La costa" }), t)).toBe(
    "Inés. De la serie La costa",
  );
});

test("the cover of a work for adults says so", () => {
  const cover = (ageRating: string | null) => coverOf(aWork("a", { ageRating, coverAssetId: "c" })).sensitive;
  expect([cover(null), cover("16"), cover("18"), cover("21"), cover("TP")]).toEqual([
    undefined,
    undefined,
    true,
    true,
    undefined,
  ]);
});
