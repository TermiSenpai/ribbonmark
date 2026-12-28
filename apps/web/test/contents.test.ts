import type { Block, ContentDocument } from "@app/content";
import { expect, test } from "vitest";
import { sectionsOf } from "../src/connectors/library.ts";

const heading = (id: string, text: string): Block => ({
  id,
  type: "heading",
  level: 2,
  content: [{ type: "text", text }],
});
const paragraph = (id: string): Block => ({ id, type: "paragraph", content: [{ type: "text", text: "x" }] });
const chapter = (...blocks: Block[]): ContentDocument => ({ version: 1, blocks, footnotes: [] });

const document = chapter(
  heading("n", "POV: Teo"),
  paragraph("1"),
  heading("a", "Barro"),
  { id: "q", type: "quote", blocks: [paragraph("2")] },
  heading("b", "Ceniza"),
  paragraph("3"),
);

test("the sections of a chapter leave out the name of who tells it", () => {
  expect(sectionsOf(document, "1", "Teo")).toEqual([
    { id: "a", title: "Barro", current: false },
    { id: "b", title: "Ceniza", current: false },
  ]);
  expect(sectionsOf(document, null, null)[0]?.title).toBe("POV: Teo");
});

test("the current section is the last one that has begun, also from inside a quote", () => {
  const current = (blockId: string) =>
    sectionsOf(document, blockId, "Teo").find((section) => section.current)?.title;
  expect([current("1"), current("a"), current("2"), current("3")]).toEqual([
    undefined,
    "Barro",
    "Barro",
    "Ceniza",
  ]);
});
