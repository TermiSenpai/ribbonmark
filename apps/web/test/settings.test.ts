import { expect, test } from "vitest";
import {
  applyChange,
  changeScope,
  effectiveSettings,
  scopesOf,
  settingsChanges,
} from "../src/reading/settings.ts";

const scopes = scopesOf({ id: "0-1", kind: "novel" });

test("the closest scope wins, value by value", () => {
  const saved = {
    all: { theme: "sepia", measure: 50 },
    "kind:novel": { measure: 60 },
    "work:0-1": { theme: "black" },
  } as const;
  expect(effectiveSettings(saved, scopes)).toMatchObject({
    theme: "black",
    measure: 60,
    lineHeight: 1.6,
    font: "read",
  });
});

test("another work is not affected by the settings of this one", () => {
  const saved = applyChange({}, scopes, "work", { theme: "black" });
  expect(effectiveSettings(saved, scopesOf({ id: "0-2", kind: "novel" })).theme).toBe("auto");
});

test("a change for everything is seen at once, even if this work had its own value", () => {
  const saved = applyChange({ "work:0-1": { theme: "black", measure: 70 } }, scopes, "all", {
    theme: "paper",
  });
  expect(effectiveSettings(saved, scopes)).toMatchObject({ theme: "paper", measure: 70 });
  expect(saved).toEqual({ all: { theme: "paper" }, "kind:novel": {}, "work:0-1": { measure: 70 } });
});

test("a setting for every work leaves alone the ones that have their own", () => {
  const saved = { "work:0-1": { theme: "black" }, all: { measure: 50 } } as const;
  expect(changeScope(saved, "all", { theme: "paper" })).toEqual({
    "work:0-1": { theme: "black" },
    all: { measure: 50, theme: "paper" },
  });
  expect(changeScope(saved, "all", { measure: undefined })).toEqual({
    "work:0-1": { theme: "black" },
    all: {},
  });
});

test("only what changes is sent, and what is taken away is said", () => {
  expect(
    settingsChanges({ theme: "sepia", measure: 60, font: "ui" }, { theme: "sepia", measure: 70, size: 20 }),
  ).toEqual({ measure: 70, font: null });
  expect(settingsChanges(undefined, undefined)).toEqual({});
});
