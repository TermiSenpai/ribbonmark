// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import { ReorderList, SearchPanel } from "../src/index.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView = () => undefined;

async function show(content: ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  onTestFinished(async () => {
    await act(() => root.unmount());
    host.remove();
  });
  await act(() => root.render(content));
  return { host, render: (next: ReactNode) => act(() => root.render(next)) };
}
const press = (key: string) =>
  act(() => {
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });

test("the arrows go through the results and Enter opens the first one", async () => {
  const opened: string[] = [];
  const row = (id: string) => ({ id, title: id, onSelect: () => opened.push(id) });
  const { host } = await show(
    <SearchPanel
      label="Search"
      placeholder=""
      value="x"
      onChange={() => undefined}
      filters={null}
      enterHint="Enter"
      groups={[
        { id: "works", title: "Works", rows: [row("a")] },
        { id: "text", title: "Text", rows: [row("b")] },
      ]}
    />,
  );
  const input = host.querySelector("input")!;
  input.focus();
  await press("Enter");
  expect(opened).toEqual(["a"]);
  await press("ArrowDown");
  await press("ArrowDown");
  expect(document.activeElement?.textContent).toContain("b");
  await press("ArrowDown");
  expect(document.activeElement?.textContent).toContain("b");
  await press("ArrowUp");
  await press("ArrowUp");
  expect(document.activeElement).toBe(input);
});

test("a row moves with the arrows on its handle, and it is said", async () => {
  const onMove = vi.fn();
  const list = (ids: string[]) => (
    <ReorderList
      items={ids.map((id) => ({ id, name: id, content: id }))}
      labels={{
        handle: (name) => `Move ${name}`,
        moved: (name, place, total) => `${name} ${place}/${total}`,
      }}
      onMove={onMove}
    />
  );
  const { host, render } = await show(list(["a", "b", "c"]));
  const handle = (id: string) => host.querySelector<HTMLElement>(`[data-id=${id}] button`)!;
  handle("a").focus();
  await press("ArrowUp");
  expect(onMove).not.toHaveBeenCalled();
  await press("ArrowDown");
  expect(onMove).toHaveBeenCalledWith("a", 1);
  await render(list(["b", "a", "c"]));
  expect(document.activeElement).toBe(handle("a"));
  expect(host.querySelector("[role=status]")?.textContent).toBe("a 2/3");
});
