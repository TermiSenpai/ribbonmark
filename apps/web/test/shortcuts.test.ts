import { expect, test } from "vitest";
import { clashOf, keysOf, keyText, shortcutActions, sideOf } from "../src/reading/shortcuts.ts";

test("every way of holding it has a different key for each thing", () => {
  for (const touchZones of ["normal", "oneHand", "leftHanded"] as const) {
    const keys = keysOf({ touchZones });
    expect(new Set(Object.values(keys)).size).toBe(shortcutActions.length);
    for (const action of shortcutActions) expect(clashOf(keys, action, keys[action])).toBeNull();
  }
});

test("a key of one's own goes over the ones of the preset", () => {
  expect(keysOf({}).contents).toBe("t");
  expect(keysOf({ shortcuts: { contents: "g" } })).toMatchObject({ contents: "g", settings: "a" });
});

test("a key does only one thing", () => {
  const keys = keysOf({});
  expect(clashOf(keys, "contents", "a")).toBe("settings");
  expect(clashOf(keys, "contents", "t")).toBeNull();
  // They have a use that cannot be moved.
  for (const key of ["escape", "tab", "n", "1", "arrowup", " "])
    expect(clashOf(keys, "contents", key)).toBe("reserved");
  expect(clashOf(keys, "contents", "g")).toBeNull();
});

test("keys are written as they are on the keyboard", () => {
  expect(["arrowleft", "t", "[", "f5"].map(keyText)).toEqual(["←", "T", "[", "F5"]);
});

test("each side of the screen turns the page as whoever reads holds it", () => {
  const sides = (zones: Parameters<typeof sideOf>[1]) => [0.1, 0.5, 0.9].map((place) => sideOf(place, zones));
  expect(sides("normal")).toEqual(["left", null, "right"]);
  expect(sides("leftHanded")).toEqual(["right", null, "left"]);
  expect(sides("oneHand")).toEqual(["forward", null, "forward"]);
});
