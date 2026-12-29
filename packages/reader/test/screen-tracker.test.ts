// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { type Point, ScreenTracker } from "../src/index.ts";

const WIDTH = 1000;

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(WIDTH);
  Element.prototype.scrollTo = function (this: Element, options?: ScrollToOptions | number) {
    if (typeof options === "object") this.scrollLeft = options.left ?? 0;
  } as Element["scrollTo"];
});
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Every screen, with the names of its pages. `g.5` is the second half of the block `g`. */
function open(screens: string[][], dir: "ltr" | "rtl" = "ltr") {
  let page = 0;
  const draw = (names: string[][]) =>
    names
      .map((pages) => {
        const drawn = pages.map((name) => {
          const [block, half] = name.split(".");
          const lazy = '<img loading="lazy" alt="">';
          return `<div data-page="${page++}" data-block-id="${block}" data-fraction="${half ? 0.5 : 0}">${lazy}</div>`;
        });
        return `<section data-screen>${drawn.join("")}</section>`;
      })
      .join("");
  document.body.innerHTML = `<div id="box" dir="${dir}"><article>${draw(screens)}</article></div>`;
  const root = document.querySelector("article")!;
  const box = document.querySelector<HTMLElement>("#box")!;
  const moves: Point[] = [];
  const tracker = new ScreenTracker(root, box, (point) => moves.push(point));
  const redraw = (names: string[][]) => {
    page = 0;
    root.innerHTML = draw(names);
  };
  return { tracker, box, moves, redraw, root };
}

test("goes from screen to screen and says which pages are in view", () => {
  const { tracker, box, moves } = open([["a"], ["b", "c"], ["d"]]);
  tracker.goTo(null);
  expect(tracker.pages()).toEqual({ from: 1, to: 1, total: 4, isEnd: false });
  tracker.turn(1);
  expect(tracker.pages()).toEqual({ from: 2, to: 3, total: 4, isEnd: false });
  expect(box.scrollLeft).toBe(WIDTH);
  expect(moves.at(-1)).toEqual({ blockId: "b", charOffset: 0 });
  expect(tracker.progress()).toBe(0.5);
  tracker.turn(1);
  expect(tracker.progress()).toBe(1);
  expect(tracker.turn(1)).toBe(true);
  expect(tracker.pages().isEnd).toBe(true);
  expect(tracker.turn(1)).toBe(false);
  expect(tracker.current()).toEqual({ blockId: "d", charOffset: 0 });
});

test("from right to left the box scrolls the other way", () => {
  const { tracker, box } = open([["a"], ["b"], ["c"]], "rtl");
  tracker.goTo({ blockId: "c", charOffset: 0 });
  expect(box.scrollLeft).toBe(-2 * WIDTH);
  tracker.turn(-1);
  expect(box.scrollLeft).toBe(-WIDTH);
});

test("finds a page inside of a gallery, and keeps it when the pages go in pairs", () => {
  const { tracker, redraw } = open([["a"], ["g"], ["g.5"], ["b"]]);
  tracker.goTo({ blockId: "g", charOffset: 0, blockFraction: 0.6 });
  expect(tracker.pages().from).toBe(3);
  tracker.turn(-1);
  tracker.turn(1);
  expect(tracker.current()).toEqual({ blockId: "g", charOffset: 0, blockFraction: 0.5 });
  redraw([["a"], ["g", "g.5"], ["b"]]);
  tracker.goTo(tracker.current());
  expect(tracker.pages()).toMatchObject({ from: 2, to: 3 });
  expect(tracker.isInView({ blockId: "g", charOffset: 0 })).toBe(true);
  expect(tracker.isInView({ blockId: "b", charOffset: 0 })).toBe(false);
});

test("only the pages that are near are loaded", () => {
  const { tracker, root } = open([["a"], ["b"], ["c"], ["d"], ["e"], ["f"]]);
  tracker.goTo(null);
  const isAsked = [...root.querySelectorAll("img")].map((picture) => picture.loading === "eager");
  expect(isAsked).toEqual([true, true, true, false, false, false]);
});

test("the focus in what comes after the chapter shows it, moved by the browser or not", () => {
  const { tracker, box } = open([["a"], ["b"]]);
  const next = document.createElement("button");
  box.append(next);
  tracker.goTo(null);
  next.focus();
  expect(tracker.pages().isEnd).toBe(true);
  box.scrollLeft = 1.3 * WIDTH;
  box.dispatchEvent(new Event("scroll"));
  expect(tracker.pages().isEnd).toBe(true);
  expect(box.scrollLeft).toBe(2 * WIDTH);
});
