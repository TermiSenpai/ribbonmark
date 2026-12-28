// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import { type ChapterItem, ChapterList } from "../src/index.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

test("the sections of a chapter lead to their place", async () => {
  const onSelect = vi.fn();
  const item: ChapterItem = {
    id: "1",
    title: "1. La sal",
    meta: "Teo, 9 min",
    progress: 0.4,
    finished: false,
    isNew: false,
    current: true,
    link: <a href="/1">.</a>,
    sections: [
      { id: "a", title: "Barro", current: false, onSelect },
      { id: "b", title: "Ceniza", current: true, onSelect: () => undefined },
    ],
  };
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  onTestFinished(async () => {
    await act(() => root.unmount());
    host.remove();
  });
  await act(() =>
    root.render(<ChapterList items={[item]} labels={{ finished: "F", isNew: "N", progress: "P" }} />),
  );
  const buttons = [...host.querySelectorAll("button")];
  expect(buttons.map((button) => [button.textContent, button.getAttribute("aria-current")])).toEqual([
    ["Barro", null],
    ["Ceniza", "true"],
  ]);
  await act(() => buttons[0]!.click());
  expect(onSelect).toHaveBeenCalledOnce();
});
