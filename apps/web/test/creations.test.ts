import type { WorkInput } from "@app/api-contract";
import { spanish } from "@app/i18n/testing";
import { expect, test } from "vitest";
import {
  creationState,
  daysLeft,
  formOf,
  languageOptions,
  momentText,
  namesIn,
  readForm,
  statusText,
  trashTitle,
} from "../src/connectors/creations.ts";

const { t } = spanish();
const work: WorkInput = {
  title: "The tides",
  originalTitle: null,
  authors: ["Ana", "Luis Vera"],
  language: "es",
  kind: "novel",
  readingProfile: "flow",
  readingDirection: "ltr",
  status: "ongoing",
  synopsis: "",
  genres: [],
  tags: ["sea"],
  contentWarnings: [],
  series: "Orsa",
  seriesNumber: 1.5,
  year: 2026,
  ageRating: "12",
};

test("names are separated by commas, without empty or repeated ones", () => {
  expect(namesIn(" Ana , Luis Vera,, Ana;Eva ")).toEqual(["Ana", "Luis Vera", "Eva"]);
  expect(namesIn("  ")).toEqual([]);
});

test("the form gives back the work it was filled with", () => {
  const form = formOf(work, "es");
  expect(form.seriesNumber).toBe("1,5");
  expect(readForm(form, work)).toEqual({ work });
});

test("the form says every mistake at once", () => {
  const form = { ...formOf(work, "es"), title: " ", year: "soon", seriesNumber: "one" };
  expect(readForm(form, work)).toEqual({ problems: ["title", "seriesNumber", "year"] });
});

test("the language of a work is always among the ones to choose", () => {
  const options = languageOptions("es", "oc");
  expect(options.find(({ value }) => value === "oc")?.label).toBe("Occitano");
  expect(options.find(({ value }) => value === "es")?.label).toBe("Español");
});

test("what readers can see of a work", () => {
  expect(creationState({ published: 0, pending: 2 }, t).label).toBe("Sin publicar");
  expect(creationState({ published: 3, pending: 1 }, t).label).toBe("Cambios sin publicar");
  expect(creationState({ published: 3, pending: 0 }, t).label).toBe("Publicada");
});

test("the trash counts the days that are left", () => {
  const now = new Date("2026-06-15T12:00:00Z");
  expect(daysLeft({ expiresAt: "2026-06-20T11:00:00Z" }, now)).toBe(5);
  expect(daysLeft({ expiresAt: "2026-06-14T11:00:00Z" }, now)).toBe(0);
});

test("a chapter in the trash says of which work it is", () => {
  const chapter = {
    type: "chapter" as const,
    id: "c",
    title: null,
    number: "10",
    workTitle: "Orsa",
    coverAssetId: null,
    chapterCount: 0,
    words: 640,
    linked: false,
    removedAt: "",
    expiresAt: "",
  };
  expect(trashTitle(chapter, t)).toBe("Orsa, cap. 10");
  expect(trashTitle({ ...chapter, title: "The end" }, t)).toBe("Orsa, cap. 10: The end");
});

test("today and yesterday go by their names", () => {
  const now = new Date(2026, 5, 15, 12);
  expect(momentText(new Date(2026, 5, 15, 9, 5), "es", t, now)).toBe("Hoy, 09:05");
  expect(momentText(new Date(2026, 5, 14, 23, 50), "es", t, now)).toBe("Ayer, 23:50");
  expect(momentText(new Date(2026, 4, 2, 8, 0), "es", t, now)).toBe("2 de mayo, 08:00");
});

test("a published text has nothing to say about how it is saved", () => {
  const ago = () => "hace 2 min";
  expect(statusText({ state: "saved", savedAt: null }, ago, t)).toBe("");
  expect(statusText({ state: "saved", savedAt: "x" }, ago, t)).toBe("Guardado hace 2 min");
  expect(statusText({ state: "saving" }, ago, t)).toBe("Guardando");
});
