// @vitest-environment jsdom
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test } from "vitest";
import { applyLook } from "../src/look.ts";

const early = await readFile(join(import.meta.dirname, "../public/look.js"), "utf8");
const bars = () =>
  [...document.querySelectorAll<HTMLMetaElement>("meta[name=theme-color]")].map(({ media }) => media);
const device = ["(prefers-color-scheme: light)", "(prefers-color-scheme: dark)"];

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = () => ({ matches: false }) as MediaQueryList;
  document.head.innerHTML = device
    .map((media, index) => `<meta name="theme-color" media="${media}" data-of="${["light", "dark"][index]}">`)
    .join("");
});

test("the bar of the browser has the colour of the chosen mode", () => {
  applyLook({ colorMode: "dark" });
  expect(bars()).toEqual(["not all", "all"]);
  applyLook({ colorMode: "light" });
  expect(bars()).toEqual(["all", "not all"]);
  applyLook({ colorMode: "auto" });
  expect(bars()).toEqual(device);
});

test("it has it from the first paint", () => {
  localStorage.setItem("look", JSON.stringify({ marks: { mode: "dark" }, scale: 1 }));
  new Function(early)();
  expect(bars()).toEqual(["not all", "all"]);
});
