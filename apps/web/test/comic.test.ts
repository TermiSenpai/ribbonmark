import type { ContentDocument } from "@app/content";
import { expect, test } from "vitest";
import { comicLayout } from "../src/reading/comic.ts";
import { defaults } from "../src/reading/settings.ts";

const document = (
  blocks: ContentDocument["blocks"],
  more: Partial<ContentDocument> = {},
): ContentDocument => ({
  version: 1,
  blocks,
  footnotes: [],
  ...more,
});
const drawn = document([{ id: "a", type: "media", media: { kind: "image", src: "a", alt: "" } }]);
const written = document([{ id: "a", type: "paragraph", content: [{ type: "text", text: "Al andén." }] }]);
const manga = { readingProfile: "paged", readingDirection: "rtl" } as const;

test("a chapter of pictures is read in pages, one or two by the room there is", () => {
  const alone = comicLayout(drawn, manga, defaults, false);
  expect(alone).toEqual({
    direction: "rtl",
    look: { kind: "pages", columns: 1, coverAlone: true, fit: "screen", trim: false },
  });
  expect(comicLayout(drawn, manga, defaults, true)?.look).toMatchObject({ columns: 2 });
  expect(comicLayout(drawn, manga, { ...defaults, pageView: "one" }, true)?.look).toMatchObject({
    columns: 1,
  });
});

test("the reader can choose the other direction", () => {
  expect(comicLayout(drawn, manga, { ...defaults, direction: "ltr" }, false)?.direction).toBe("ltr");
});

test("what a chapter says about itself goes before what its work says", () => {
  const own = document(drawn.blocks, { readingProfile: "strip" });
  expect(comicLayout(own, manga, defaults, true)).toEqual({
    direction: "ltr",
    look: { kind: "strip", width: 700, gap: 0 },
  });
  expect(comicLayout(document(drawn.blocks, { readingProfile: "flow" }), manga, defaults, true)).toBeNull();
});

test("a chapter that is written is read as a text, whatever its work is", () => {
  expect(comicLayout(written, manga, defaults, true)).toBeNull();
});
