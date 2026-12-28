import type { Block, ContentDocument } from "@app/content";
import { expect, test } from "vitest";
import { comicPages, screensOf } from "../src/comic-pages.ts";
import { marginsOf } from "../src/margins.ts";

const doc = (...blocks: Block[]): ContentDocument => ({ version: 1, blocks, footnotes: [] });
const image = (src: string, width = 200, height = 300) => ({
  kind: "image" as const,
  src,
  alt: "",
  width,
  height,
});
const page = (id: string, width?: number): Block => ({ type: "media", id, media: image(id, width) });
const text = (id: string): Block => ({ type: "paragraph", id, content: [{ type: "text", text: "Hola." }] });
const pages = (...blocks: Block[]) => comicPages(doc(...blocks));
/** The first block of every page, by screens. */
const screens = (list: ReturnType<typeof pages>, columns: 1 | 2, coverAlone = true) =>
  screensOf(list, { columns, coverAlone }).map((screen) =>
    screen.map((index) => list[index]!.blockId).join("+"),
  );

test("every picture is a page, and the text between them is another one", () => {
  const gallery: Block = { type: "gallery", id: "g", items: [image("x"), image("y")] };
  const list = pages(page("a"), text("t1"), { type: "sceneBreak", id: "s" }, text("t2"), gallery);
  expect(list.map(({ blockId, fraction, blocks }) => [blockId, fraction, blocks?.length ?? 0])).toEqual([
    ["a", 0, 0],
    ["t1", 0, 3],
    ["g", 0, 0],
    ["g", 0.5, 0],
  ]);
  expect(pages(page("a"), { type: "sceneBreak", id: "s" }, page("b"))).toHaveLength(2);
});

test("two pages share the screen, with the cover alone or not", () => {
  const list = pages(page("a"), page("b"), page("c"), page("d"));
  expect(screens(list, 1)).toEqual(["a", "b", "c", "d"]);
  expect(screens(list, 2)).toEqual(["a", "b+c", "d"]);
  expect(screens(list, 2, false)).toEqual(["a+b", "c+d"]);
});

test("a double page and a text never share the screen", () => {
  const list = pages(
    page("a"),
    page("b"),
    page("w", 400),
    page("c"),
    page("d"),
    text("t"),
    page("e"),
    page("f"),
  );
  expect(screens(list, 2)).toEqual(["a", "b", "w", "c+d", "t", "e+f"]);
  expect(screens(pages(page("w", 400), page("a"), page("b")), 2)).toEqual(["w", "a+b"]);
});

/** Letters are ink and dots are paper. */
function scan(...rows: string[]) {
  const data = rows.flatMap((row) =>
    [...row].flatMap((dot) => (dot === "." ? [250, 250, 250, 255] : [10, 10, 10, 255])),
  );
  return { data: Uint8ClampedArray.from(data), width: rows[0]!.length, height: rows.length };
}

test("the margins are what has the colour of the edge at every side", () => {
  const picture = scan(
    "..........",
    "..........",
    "..xxxxx...",
    "..x...x...",
    "..xxxxx...",
    "..........",
    "..........",
    "..........",
  );
  expect(marginsOf(picture)).toEqual({ left: 0.2, right: 0.3, top: 0.25, bottom: 0.375 });
});

test("a page without margins, empty or with too little inside stays whole", () => {
  const whole = { left: 0, right: 0, top: 0, bottom: 0 };
  expect(marginsOf(scan("xx", "xx"))).toEqual(whole);
  expect(marginsOf(scan("x.x.", ".x.x"))).toEqual(whole);
  expect(
    marginsOf(
      scan(...Array.from({ length: 20 }, (_, row) => (row === 10 ? "..........x........." : ".".repeat(20)))),
    ),
  ).toEqual(whole);
});
