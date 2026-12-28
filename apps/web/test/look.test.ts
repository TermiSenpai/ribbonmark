import { describe, expect, test } from "vitest";
import { lookOf, scaleThatFits, startOf } from "../src/look.ts";

describe("how the app looks", () => {
  test("without choices everything follows the device", () => {
    expect(lookOf({}, { contrast: false })).toEqual({ marks: {}, scale: 1 });
    expect(
      lookOf({ colorMode: "auto", coverSize: "medium", interfaceSize: 100 }, { contrast: false }),
    ).toEqual({
      marks: {},
      scale: 1,
    });
  });

  test("each choice leaves its mark on the page", () => {
    const look = lookOf(
      {
        colorMode: "dark",
        coverSize: "large",
        lessMotion: true,
        hidesSensitiveCovers: false,
        interfaceSize: 125,
        highContrast: true,
        dyslexiaFont: true,
        largeTargets: true,
      },
      { contrast: false },
    );
    expect(look).toEqual({
      marks: {
        mode: "dark",
        covers: "large",
        motion: "less",
        veil: "off",
        contrast: "more",
        letters: "dyslexia",
        targets: "large",
      },
      scale: 1.25,
    });
  });

  test("a device that asks for more contrast gets it", () => {
    expect(lookOf({}, { contrast: true }).marks).toEqual({ contrast: "more" });
    // Unless it was turned off here.
    expect(lookOf({ highContrast: false }, { contrast: true }).marks).toEqual({});
  });
});

describe("what is seen first", () => {
  test("only someone who opens the app by its home goes elsewhere", () => {
    expect(startOf("library", "/", "navigate")).toBe("/library");
    expect(startOf("reading", "/", "navigate")).toBe("/continue");
    expect(startOf("home", "/", "navigate")).toBeNull();
    expect(startOf(undefined, "/", "navigate")).toBeNull();
    expect(startOf("library", "/works/1", "navigate")).toBeNull();
    expect(startOf("library", "/", "reload")).toBeNull();
  });
});

test("the interface grows only while the screen still has the width of a small phone", () => {
  expect(scaleThatFits(1.5, 1280)).toBe(1.5);
  expect(scaleThatFits(1.5, 390)).toBeCloseTo(1.22, 2);
  expect(scaleThatFits(1.5, 320)).toBe(1);
  expect(scaleThatFits(0.9, 300)).toBe(0.9);
});
