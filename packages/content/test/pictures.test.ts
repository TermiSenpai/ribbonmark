import { expect, test } from "vitest";
import { type Block, type ContentDocument, countPages, effortOf, isPictorial } from "../src/index.ts";

const doc = (...blocks: Block[]): ContentDocument => ({ version: 1, blocks, footnotes: [] });
const text = (id: string): Block => ({ type: "paragraph", id, content: [{ type: "text", text: "Hola." }] });
const image = (id: string) => ({ kind: "image" as const, src: id, alt: "" });
const page = (id: string): Block => ({ type: "media", id, media: image(id) });

test("a chapter with more pictures than text has pages", () => {
  const comic = doc(page("a"), text("t"), page("b"), {
    type: "gallery",
    id: "g",
    items: [image("c"), image("d")],
  });
  expect(isPictorial(comic)).toBe(true);
  expect(countPages(comic)).toBe(4);
});

test("an illustrated text and a chapter to listen to have none", () => {
  expect(countPages(doc(text("a"), page("p"), text("b")))).toBe(0);
  const spoken = doc({ type: "media", id: "a", media: { kind: "audio", src: "a", alt: "" } });
  expect(isPictorial(spoken)).toBe(false);
  expect(countPages(spoken)).toBe(0);
});

test("a page takes some time too, as if it had words", () => {
  expect(effortOf({ words: 100, pages: 0 })).toBe(100);
  expect(effortOf({ words: 0, pages: 22 })).toBeGreaterThan(22 * 20);
  expect(effortOf({ words: 100, pages: 2 })).toBe(100 + effortOf({ words: 0, pages: 2 }));
});
