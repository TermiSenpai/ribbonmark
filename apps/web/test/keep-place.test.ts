// @vitest-environment jsdom
import { expect, test } from "vitest";
import { distanceTo, placeIn } from "../src/writing/keep-place.ts";

/** Blocks one after another, `scrolled` pixels up. A hidden one has no height. */
function page(attribute: string, heights: Record<string, number>, scrolled: number) {
  const root = document.createElement("div");
  let top = -scrolled;
  for (const [id, height] of Object.entries(heights)) {
    const element = document.createElement("p");
    element.setAttribute(attribute, id);
    const box = { top, bottom: top + height, height } as DOMRect;
    element.getBoundingClientRect = () => box;
    top += height;
    root.append(element);
  }
  return root;
}

test("The place is the first block below the bars", () => {
  expect(placeIn(page("data-id", { a: 500, b: 300, c: 900 }, 450), 450)).toEqual({ id: "b", top: 50 });
});

test("At the beginning of the page there is no place to keep", () => {
  expect(placeIn(page("data-id", { a: 500 }, 0), 0)).toBeNull();
});

test("The same block is looked for in the other view, where everything has another height", () => {
  const preview = page("data-block-id", { a: 900, b: 700, c: 900 }, 0);
  expect(distanceTo(preview, { id: "b", top: 50 })).toBe(850);
});

test("A block that is hidden or gone has no place", () => {
  const preview = page("data-block-id", { a: 900, b: 0 }, 0);
  expect(distanceTo(preview, { id: "b", top: 50 })).toBeNull();
  expect(distanceTo(preview, { id: "z", top: 50 })).toBeNull();
});
