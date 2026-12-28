import { describe, expect, test } from "vitest";
import { lookOf, scaleOfScreen, scaleThatFits, startOf } from "../src/look.ts";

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

describe("on a big screen everything is bigger", () => {
  const full = (screenWidth: number, screenHeight: number, width = screenWidth) =>
    scaleOfScreen({ width, screenWidth, screenHeight });

  test("up to the size it was drawn for nothing changes", () => {
    expect(full(320, 568)).toBe(1);
    expect(full(834, 1112)).toBe(1);
    expect(full(1440, 900)).toBe(1);
    expect(full(1920, 1200)).toBe(1);
  });

  test("a bigger one shows the same, in proportion", () => {
    expect(full(2560, 1440)).toBe(1.3125);
    expect(full(3840, 2160)).toBe(2);
    expect(full(7680, 4320)).toBe(4);
  });

  test("a very wide one grows by its height, and has more room to the sides", () => {
    expect(full(3440, 1440)).toBe(1.3125);
    expect(full(5120, 1440)).toBe(1.3125);
  });

  test("in half a screen, or in one that stands, the columns still fit", () => {
    expect(full(3840, 2160, 1920)).toBe(1.3125);
    expect(full(2160, 3840)).toBe(1.5);
    expect(full(3840, 2160, 900)).toBe(1);
  });

  test("enlarging the page never makes it smaller", () => {
    const sizes = [1, 1.25, 1.5, 2, 3, 4].map((zoom) => zoom * full(3840, 2160, 3840 / zoom));
    expect(sizes.every((size, index) => index === 0 || size >= sizes[index - 1]! - 1 / 8)).toBe(true);
    expect(sizes[2]).toBeGreaterThan(2.5);
  });
});
