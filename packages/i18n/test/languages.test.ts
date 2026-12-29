import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  chooseLanguage,
  languagesBehind,
  type Texts,
  textProblems,
  translatedPercent,
} from "../src/languages.ts";
import es from "../src/locales/es.json" with { type: "json" };
import { pseudoTexts } from "../src/pseudo.ts";

const folder = new URL("../src/locales/", import.meta.url);
const locales = readdirSync(folder).map((file) => ({
  code: file.replace(".json", ""),
  texts: JSON.parse(readFileSync(new URL(file, folder), "utf8")) as Texts,
}));

describe("every translation", () => {
  test.each(locales)("$code can be used", ({ code, texts }) => {
    expect(Intl.getCanonicalLocales(code)).toEqual([code]);
    expect(textProblems(texts, es, code)).toEqual([]);
  });

  test("Spanish is the source, and English is complete", () => {
    const percents = Object.fromEntries(
      locales.map(({ code, texts }) => [code, translatedPercent(texts, es)]),
    );
    expect(percents).toMatchObject({ es: 100, en: 100 });
  });
});

describe("what is wrong in a translation", () => {
  const source: Texts = { a: "Hola, {{name}}", b: { c_one: "{{count}} obra", c_other: "{{count}} obras" } };

  test("texts that nobody uses, and values that are lost or invented", () => {
    expect(textProblems({ a: "Hi", x: "?", b: { c_other: "{{number}} works" } }, source, "en")).toEqual([
      "a: {{name}} is missing",
      "x: it is not in the source",
      "b.c_other: {{count}} is missing",
      "b.c_other: {{number}} is not in the source",
    ]);
  });

  test("each language has its own plurals, and one of them can go without the number", () => {
    const texts = { b: { c_one: "One work", c_few: "{{count}} prace", c_other: "{{count}} works" } };
    expect(textProblems(texts, source, "pl")).toEqual([]);
    expect(textProblems(texts, source, "en")).toEqual(["b.c_few: it is not a plural of this language"]);
  });

  test("a plural needs its general form", () => {
    expect(textProblems({ b: { c_one: "{{count}} work" } }, source, "en")).toEqual([
      "b.c_other: it is missing",
    ]);
  });

  test("how much is translated counts a plural once", () => {
    expect(translatedPercent({ b: { c_one: "{{count}} work", c_other: "{{count}} works" } }, source)).toBe(
      50,
    );
    expect(translatedPercent({ a: "" }, source)).toBe(0);
    // Never says that everything is done when something is missing.
    const many = Object.fromEntries(Array.from({ length: 1000 }, (_, index) => [`k${index}`, "x"]));
    expect(translatedPercent({ ...many, k0: "" }, many)).toBe(99);
  });
});

describe("the language of the app", () => {
  const known = ["en", "es", "pt-BR"];
  const choose = (from: { saved?: string; wanted?: string[]; isKnownDevice?: boolean }) =>
    chooseLanguage({ wanted: [], isKnownDevice: false, saved: undefined, ...from }, known);

  test("is the chosen one", () => {
    expect(choose({ saved: "en", wanted: ["es-ES"] })).toBe("en");
  });

  test("without a choice, the first one that the browser asks for", () => {
    expect(choose({ wanted: ["fr-FR", "es-MX", "en"] })).toBe("es");
    expect(choose({ wanted: ["pt-PT", "en"] })).toBe("pt-BR");
    expect(choose({ wanted: ["pt-br"] })).toBe("pt-BR");
  });

  test("is English for whoever speaks none of them", () => {
    expect(choose({ wanted: ["fr-FR"] })).toBe("en");
    expect(choose({ saved: "xx", wanted: ["not a code"] })).toBe("en");
  });

  test("stays in Spanish where it was already used before there were others", () => {
    expect(choose({ wanted: ["en-US"], isKnownDevice: true })).toBe("es");
  });
});

test("only what is not complete needs others behind", () => {
  const all = [
    { code: "es", percent: 100 },
    { code: "en", percent: 98 },
    { code: "fr", percent: 40 },
    { code: "de", percent: 100 },
  ];
  expect(languagesBehind("es", all)).toEqual([]);
  expect(languagesBehind("de", all)).toEqual([]);
  expect(languagesBehind("fr", all)).toEqual(["en", "es"]);
  expect(languagesBehind("en", all)).toEqual(["es"]);
});

test("the invented language is longer, and keeps its values", () => {
  const texts = pseudoTexts({ a: "Volver a {{name}}", b: { c: "Sí" } });
  expect(texts.a).toMatch(/^\[.*\{\{name\}\}.*\]$/);
  expect((texts.a as string).length).toBeGreaterThan("Volver a {{name}}".length * 1.3);
  expect(textProblems(pseudoTexts(es), es, "es")).toEqual([]);
});
