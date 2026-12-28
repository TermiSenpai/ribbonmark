// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PageTracker, type Point } from "../src/index.ts";

const WIDTH = 1000;
let columns: 1 | 2 = 1;
/** Letters that fit in a column. */
let capacity = 100;
let arrange: () => void;

/** A browser that only knows how to put one letter after another, in columns. */
beforeEach(() => {
  columns = 1;
  capacity = 100;
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        arrange = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  const before = (element: Element) => {
    let letters = 0;
    for (let item = element.previousElementSibling; item; item = item.previousElementSibling)
      letters += item.textContent.length;
    return letters;
  };
  const box = () => document.querySelector<HTMLElement>("#box")!;
  const rect = (letter: number) => {
    const column = Math.floor(letter / capacity);
    return new DOMRect(column * (WIDTH / columns) + 20 - box().scrollLeft, 0, 10, 10);
  };
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(WIDTH);
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
    const start = before(this);
    const end = start + Math.max(1, this.textContent.length) - 1;
    const first = Math.floor(start / capacity);
    const count = Math.floor(end / capacity) - first + 1;
    return Array.from({ length: count }, (_, i) =>
      rect(i === 0 ? start : (first + i) * capacity),
    ) as unknown as DOMRectList;
  });
  Range.prototype.getClientRects = function (this: Range) {
    const block = this.startContainer.parentElement!.closest("p")!;
    return [rect(before(block) + this.startOffset)] as unknown as DOMRectList;
  };
  Element.prototype.scrollTo = function (this: Element, options?: ScrollToOptions | number) {
    if (typeof options === "object") this.scrollLeft = options.left ?? 0;
  } as Element["scrollTo"];
});
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A chapter with blocks of so many letters. */
function open(...lengths: number[]) {
  document.body.innerHTML = `<div id="box"><article>${lengths
    .map((length, index) => `<p data-block-id="b${index}" data-text>${"a".repeat(length)}</p>`)
    .join("")}</article></div>`;
  const box = document.querySelector<HTMLElement>("#box")!;
  const moves: Point[] = [];
  const article = document.querySelector("article")!;
  const pages = new PageTracker(article, box, columns, (point) => moves.push(point));
  return { box, pages, moves };
}

test("turning goes page by page, then to the end of the chapter, and no further", () => {
  const { pages, box } = open(150, 100);
  expect(pages.pages()).toEqual({ from: 1, to: 1, total: 3, isEnd: false });
  expect(pages.progress()).toBe(0);
  expect(pages.turn(1)).toBe(true);
  expect(pages.current()).toEqual({ blockId: "b0", charOffset: 100 });
  pages.turn(1);
  expect(pages.current()).toEqual({ blockId: "b1", charOffset: 50 });
  expect(pages.progress()).toBe(1);
  expect(pages.turn(1)).toBe(true);
  expect(pages.pages()).toEqual({ from: 3, to: 3, total: 3, isEnd: true });
  expect(box.scrollLeft).toBe(3 * WIDTH);
  expect(pages.current()).toEqual({ blockId: "b1", charOffset: 50 });
  expect(pages.turn(1)).toBe(false);
});

test("there is nothing before the first page", () => {
  const { pages } = open(150);
  expect(pages.turn(-1)).toBe(false);
  expect(pages.pages().from).toBe(1);
});

test("with larger letters the line being read stays on screen", () => {
  const { pages, moves } = open(150, 300);
  pages.goTo({ blockId: "b1", charOffset: 180 });
  expect(pages.pages().from).toBe(4);
  capacity = 40;
  arrange();
  expect(pages.pages()).toMatchObject({ from: 9, total: 12 });
  expect(pages.isInView({ blockId: "b1", charOffset: 180 })).toBe(true);
  expect(pages.current()).toEqual({ blockId: "b1", charOffset: 180 });
  expect(moves).toEqual([]);
});

test("when the chapter grows, its end moves with it", async () => {
  const { pages, box } = open(150);
  expect(box.style.getPropertyValue("--screens")).toBe("2");
  const more = document.createElement("p");
  more.textContent = "a".repeat(200);
  document.querySelector("article")!.append(more);
  await Promise.resolve();
  expect(box.style.getPropertyValue("--screens")).toBe("4");
  expect(pages.pages().total).toBe(4);
});

test("two pages turn together, and the last one can be alone", () => {
  columns = 2;
  const { pages } = open(450);
  expect(pages.pages()).toEqual({ from: 1, to: 2, total: 5, isEnd: false });
  pages.seek(1);
  expect(pages.pages()).toEqual({ from: 5, to: 5, total: 5, isEnd: false });
});

test("when something else moves the box, it ends at the edge of a page", () => {
  const { pages, box } = open(450);
  box.scrollLeft = 1700;
  box.dispatchEvent(new Event("scroll"));
  expect(box.scrollLeft).toBe(2000);
  expect(pages.current()).toEqual({ blockId: "b0", charOffset: 200 });
});

test("a finger moves the page, and letting go puts it back", () => {
  const { pages, box, moves } = open(450);
  pages.turn(1);
  moves.length = 0;
  pages.drag(-120);
  box.dispatchEvent(new Event("scroll"));
  expect(box.scrollLeft).toBe(1120);
  pages.settle();
  expect(box.scrollLeft).toBe(1000);
  expect(moves).toEqual([]);
});
