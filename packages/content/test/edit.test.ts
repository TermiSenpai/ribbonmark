import { expect, test } from "vitest";
import type { Block, Media } from "../src/index.ts";
import { mapMedia, withoutEmptyLines } from "../src/index.ts";
import { doc, p } from "./helpers.ts";

const empty = (id: string): Block => ({ id, type: "paragraph", content: [] });

test("empty lines are not published, at any depth", () => {
  const result = withoutEmptyLines(
    doc(
      empty("a"),
      p("b", "Uno"),
      p("c", "  "),
      { id: "q", type: "quote", blocks: [empty("d")] },
      { id: "l", type: "list", ordered: false, items: [[empty("e")], [p("f", "Dos"), empty("g")]] },
      { id: "h", type: "paragraph", content: [{ type: "footnoteRef", footnoteId: "1" }] },
      { id: "s", type: "sceneBreak" },
    ),
  );
  expect(result.blocks).toMatchObject([
    { id: "b" },
    { id: "l", items: [[{ id: "f" }]] },
    { id: "h" },
    { id: "s" },
  ]);
  expect(result.blocks[1]).toMatchObject({ items: { length: 1 } });
});

test("every media is reached, inside letters, galleries and footnotes", () => {
  const media = (src: string): Media => ({ kind: "image", src, alt: "" });
  const document = {
    ...doc({
      id: "c",
      type: "callout",
      kind: "letter",
      blocks: [
        { id: "m", type: "media", media: media("a") },
        { id: "g", type: "gallery", items: [media("b")] },
      ],
    }),
    footnotes: [{ id: "1", blocks: [{ id: "n", type: "media", media: media("c") } as Block] }],
  };
  const seen: string[] = [];
  const result = mapMedia(document, (item) => {
    seen.push(item.src);
    return { ...item, src: item.src.toUpperCase() };
  });
  expect(seen).toEqual(["a", "b", "c"]);
  expect(JSON.stringify(result)).not.toMatch(/"src":"[abc]"/);
});
