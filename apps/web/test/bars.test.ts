// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, onTestFinished, test } from "vitest";
import { useBars } from "../src/reading/use-bars.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => localStorage.clear());

let bars!: ReturnType<typeof useBars>;
function Chapter() {
  bars = useBars();
  return null;
}

async function open() {
  const root = createRoot(document.createElement("div"));
  await act(() => root.render(createElement(Chapter)));
  onTestFinished(() => act(() => root.unmount()));
  // Only the last one that was opened is on screen.
  return { isVisible: () => bars.visible, tap: () => act(() => bars.toggle()) };
}
const scrollTo = (y: number) =>
  act(() => {
    Object.defineProperty(window, "scrollY", { value: y, configurable: true });
    window.dispatchEvent(new Event("scroll"));
  });

test("only a tap shows or hides the bars: scrolling does nothing to them", async () => {
  const { isVisible, tap } = await open();
  expect(isVisible()).toBe(true);
  for (const y of [2000, 4000]) await scrollTo(y);
  expect(isVisible()).toBe(true);
  await tap();
  expect(isVisible()).toBe(false);
  for (const y of [6000, 3000, 0]) await scrollTo(y);
  expect(isVisible()).toBe(false);
  await tap();
  expect(isVisible()).toBe(true);
});

test("the next chapter opens with the bars as they were left", async () => {
  await (await open()).tap();
  const next = await open();
  expect(next.isVisible()).toBe(false);
  await next.tap();
  expect((await open()).isVisible()).toBe(true);
});
