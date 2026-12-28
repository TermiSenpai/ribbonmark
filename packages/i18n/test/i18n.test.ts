import { expect, test } from "vitest";
import { createI18n, formatTimeAgo } from "../src/index.ts";

const { t } = createI18n();

test("plurals and numbers in Spanish", () => {
  expect(t("work.chapters", { count: 1 })).toBe("1 capítulo");
  expect(t("work.chapters", { count: 12 })).toBe("12 capítulos");
  expect(t("time.minutes", { count: 13 })).toBe("13 min");
});

test.each([
  [20, "hace un momento"],
  [5 * 60, "hace 5 minutos"],
  [10 * 3600, "hace 10 horas"],
  [30 * 3600, "ayer"],
  [8 * 86400, "la semana pasada"],
  [90 * 86400, "hace 3 meses"],
])("%i seconds ago is «%s»", (seconds, text) => {
  const now = new Date("2026-06-15T12:00:00Z");
  expect(formatTimeAgo(new Date(now.getTime() - seconds * 1000), "es", t, now)).toBe(text);
});

test("reading time is given in hours when it is long", () => {
  expect(t("time.hoursMinutes", { hours: 2, minutes: 5 })).toBe("2 h 5 min");
});
