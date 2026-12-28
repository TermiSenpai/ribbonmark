import { expect, test } from "vitest";
import {
  type Block,
  blockText,
  type ContentDocument,
  countWords,
  documentMedia,
  documentSchema,
  pictureText,
  textBlocks,
} from "../src/index.ts";
import { doc, p } from "./helpers.ts";

test("text of a block joins its inline pieces and turns breaks into newlines", () => {
  expect(
    blockText({
      id: "a",
      type: "paragraph",
      content: [
        { type: "text", text: "Hola, " },
        { type: "text", text: "Eva", marks: [{ type: "bold" }] },
        { type: "break" },
        { type: "footnoteRef", footnoteId: "1" },
        { type: "text", text: "Fin." },
      ],
    }),
  ).toBe("Hola, Eva\nFin.");
});

test("text blocks are listed in reading order, inside containers too", () => {
  const d = doc(
    p("a", "Uno"),
    { id: "q", type: "quote", blocks: [p("b", "Dos")] },
    { id: "l", type: "list", ordered: false, items: [[p("c", "Tres")], [p("d", "Cuatro")]] },
    { id: "s", type: "sceneBreak" },
  );
  expect(textBlocks(d).map((b) => b.id)).toEqual(["a", "b", "c", "d"]);
});

test("words are counted with Spanish letters and dialogue dashes", () => {
  expect(countWords(doc(p("a", "—¿Está dentro? —dijo él—. Sí, a las 10:30.")))).toBe(9);
});

test("a block from a newer version is kept instead of rejected", () => {
  const raw = { id: "x", type: "hologram", depth: 3 };
  const parsed = documentSchema.parse({ version: 1, blocks: [raw], footnotes: [] });
  expect(parsed.blocks[0]).toEqual({ id: "x", type: "unknown", originalType: "hologram", raw });
});

test("the media of a chapter are all found, also deep inside a note", () => {
  const image = (src: string): Block => ({ id: src, type: "media", media: { kind: "image", src, alt: "" } });
  const document: ContentDocument = {
    version: 1,
    blocks: [{ id: "q", type: "quote", blocks: [image("a")] }],
    footnotes: [{ id: "n", blocks: [{ id: "l", type: "list", ordered: false, items: [[image("b")]] }] }],
  };
  expect(documentMedia(document).map(({ src }) => src)).toEqual(["a", "b"]);
});

test("what a picture says is read too, and its description is not", () => {
  const page: Block = {
    id: "a",
    type: "media",
    media: { kind: "image", src: "1", alt: "Una viñeta", text: "¿Ya se ha ido?" },
  };
  expect(pictureText(page)).toBe("¿Ya se ha ido?");
  expect(countWords(doc(page, p("b", "Era el último.")))).toBe(7);
});
