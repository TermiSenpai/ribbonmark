import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import tokens from "../../../design/tokens.json" with { type: "json" };
import { tokensCss } from "../scripts/tokens-css.ts";

type Rule = { foreground: string[]; background: string[]; min: number };
type Colors = Record<string, string>;

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

function failures(rules: Rule[], colors: Colors) {
  return rules.flatMap(({ foreground, background, min }) =>
    foreground.flatMap((front) =>
      background
        .filter((back) => contrast(colors[front]!, colors[back]!) < min)
        .map((back) => `${front} on ${back}`),
    ),
  );
}

const palette = (mode: "dark" | "light"): Colors =>
  Object.fromEntries(Object.entries(tokens.color).map(([name, value]) => [name, value[mode]]));

test.each(["dark", "light"] as const)("the %s mode is readable", (mode) => {
  expect(failures(tokens.contrast.app, palette(mode))).toEqual([]);
});

test.each(Object.entries(tokens.reader))("the %s reader theme is readable", (_, { marks, ...theme }) => {
  expect(failures(tokens.contrast.reader, { ...palette(marks as "dark" | "light"), ...theme })).toEqual([]);
});

test.each(["dark", "light"] as const)("with more contrast the %s mode reads from further away", (mode) => {
  const strong = Object.fromEntries(
    Object.entries(tokens.strong.color).map(([name, value]) => [name, value[mode]]),
  );
  const colors = { ...palette(mode), ...strong };
  expect(failures(tokens.contrast.app, colors)).toEqual([]);
  const text = { foreground: ["text", "text-muted", "accent-text", "danger"], min: 7 };
  expect(failures([{ ...text, background: ["surface", "surface-raised", "surface-hover"] }], colors)).toEqual(
    [],
  );
});

test("the stylesheet is up to date with the tokens", async () => {
  const css = await readFile(new URL("../src/tokens.css", import.meta.url), "utf8");
  expect(css.replaceAll("\r\n", "\n")).toBe(tokensCss());
});
