import { expect, test } from "vitest";
import { clampView, zoomAt } from "../src/zoom.ts";

const stage = { width: 400, height: 300 };
const picture = { width: 400, height: 200 };

test("what is under the finger stays under it", () => {
  const point = { x: 100, y: 40 };
  const view = zoomAt({ scale: 2, x: 0, y: 0 }, 1.5, point, stage, picture);
  expect(view).toEqual({ scale: 3, x: -50, y: -20 });
});

test("a picture never leaves the screen", () => {
  expect(clampView({ scale: 2, x: 900, y: -900 }, stage, picture)).toEqual({ scale: 2, x: 200, y: -50 });
});

test("a whole picture is centred, and there is a limit to enlarging", () => {
  expect(clampView({ scale: 0.4, x: 30, y: 30 }, stage, picture)).toEqual({ scale: 1, x: 0, y: 0 });
  expect(clampView({ scale: 90, x: 0, y: 0 }, stage, picture).scale).toBe(6);
});
