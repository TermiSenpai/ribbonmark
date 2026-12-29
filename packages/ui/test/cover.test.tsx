// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { Cover } from "../src/index.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

test("a cover that does not arrive gives way to the one made from its title", () => {
  const place = document.createElement("div");
  const root = createRoot(place);
  const show = (src: string) => act(() => root.render(<Cover title="La sal" src={src} />));
  show("/one");
  act(() => void place.querySelector("img")!.dispatchEvent(new Event("error")));
  expect(place.querySelector("img")).toBeNull();
  expect(place.textContent).toBe("La sal");
  // Another one is another chance.
  show("/two");
  expect(place.querySelector("img")?.getAttribute("src")).toBe("/two");
  act(() => root.unmount());
});
