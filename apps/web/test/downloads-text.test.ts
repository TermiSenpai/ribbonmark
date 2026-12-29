import type { ChapterSize } from "@app/api-contract";
import { spanish } from "@app/i18n/testing";
import { expect, test } from "vitest";
import {
  downloadLine,
  idsOf,
  placesText,
  reachesOf,
  shareOfSpace,
  weightOf,
} from "../src/connectors/downloads.ts";
import type { Download } from "../src/offline/downloads.ts";
import { aChapter } from "./helpers.ts";

const { t } = spanish();
const chapters = Array.from({ length: 30 }, (_, index) =>
  aChapter(`c${index + 1}`, { number: String(index + 1), finished: index < 5 }),
);
const aDownload = (fields: Partial<Download> = {}): Download => ({
  workId: "w",
  title: "La sal",
  plan: { chapterIds: null, pictures: "original", sounds: true },
  skipped: [],
  paused: false,
  state: "ready",
  total: 30,
  done: 30,
  chapterIds: new Set(chapters.map(({ id }) => id)),
  bytes: { text: 1000, pictures: 0, sounds: 0 },
  ...fields,
});

test("only offers the chapters that make a difference", () => {
  expect(reachesOf(chapters, "c6")).toEqual(["all", "next", "unread"]);
  expect(reachesOf(chapters.slice(0, 3), "c1")).toEqual(["all"]);
  // Nothing has been read: the ones without reading are all of them.
  expect(
    reachesOf(
      chapters.map((chapter) => ({ ...chapter, finished: false })),
      "c1",
    ),
  ).toEqual(["all", "next"]);
  expect(reachesOf(chapters, undefined)).toEqual(["all", "unread"]);
});

test("the next ones start where the reading goes", () => {
  expect(idsOf("all", chapters, "c6")).toBeNull();
  expect(idsOf("next", chapters, "c6")).toEqual(chapters.slice(5, 15).map(({ id }) => id));
  expect(idsOf("unread", chapters, "c6")).toHaveLength(25);
});

test("says what it would take without what is already there", () => {
  const sizes: ChapterSize[] = ["c1", "c2"].map((id) => ({
    id,
    revision: 1,
    text: 1,
    pictures: 10,
    sounds: 100,
  }));
  expect(weightOf(sizes, null, true)).toEqual({ total: 222, sounds: 200 });
  expect(weightOf(sizes, null, false)).toEqual({ total: 22, sounds: 200 });
  expect(weightOf(sizes, ["c2"], true)).toEqual({ total: 111, sounds: 100 });
});

test("names the chapters there are, together or apart", () => {
  const of = (...numbers: number[]) =>
    placesText(new Set(numbers.map((number) => `c${number}`)), chapters, t);
  expect(of(12, 13, 14)).toBe("Capítulos 12 a 14");
  expect(of(12)).toBe("Capítulo 12");
  expect(of(1, 5, 9)).toBe("3 capítulos");
  expect(placesText(new Set(chapters.map(({ id }) => id)), chapters, t)).toBe("30 capítulos");
  expect(placesText(new Set(["c1", "c2"]), undefined, t)).toBe("2 capítulos");
});

test("a line says how a download is going", () => {
  const line = (fields: Partial<Download>, isOnline = true) =>
    downloadLine(aDownload(fields), chapters, isOnline, t);
  expect(line({})).toBe("30 capítulos");
  expect(line({ bytes: { text: 1, pictures: 1, sounds: 5 } })).toBe("30 capítulos, con vídeo y audio");
  expect(line({ total: 1, done: 1, chapterIds: new Set(["c1"]) })).toBe("Completa");
  const some = { done: 28, state: "working" as const };
  expect(line(some)).toBe("Descargando, faltan 2 de 30");
  expect(line({ ...some, state: "paused" })).toBe("En pausa, faltan 2 de 30");
  expect(line({ ...some, state: "full" })).toBe("No cabe más, faltan 2 de 30");
  expect(line({ ...some, state: "waiting" })).toBe("En espera, faltan 2 de 30");
  expect(line({ ...some, state: "waiting" }, false)).toBe("Seguirá con conexión, faltan 2 de 30");
  expect(line({ total: 0, done: 0, state: "working", chapterIds: new Set() })).toBe("Preparando la descarga");
});

test("shares out what is used and what is left", () => {
  const list = [
    aDownload({ bytes: { text: 100, pictures: 200, sounds: 0 } }),
    aDownload({ workId: "x", bytes: { text: 100, pictures: 0, sounds: 0 } }),
  ];
  expect(shareOfSpace(list, 600)).toEqual({
    used: 400,
    parts: [
      { id: "pictures", bytes: 200, share: 0.2 },
      { id: "text", bytes: 200, share: 0.2 },
    ],
  });
  // The browser does not always say how much there is: then, the bar is what is used.
  expect(shareOfSpace(list, null).parts.map(({ share }) => share)).toEqual([0.5, 0.5]);
  expect(shareOfSpace([], null)).toEqual({ used: 0, parts: [] });
});
