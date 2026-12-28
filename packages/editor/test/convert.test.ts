import { allBlocks, type Block, type ContentDocument, documentSchema, type Inline } from "@app/content";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { arbitraryDocument } from "../../content/test/arbitrary.ts";
import { fromEditor, toEditor } from "../src/convert.ts";

const ORDER = ["link", "language", "bold", "italic", "underline", "strike", "superscript", "code"];

/** Two texts that look the same are the same: how they were cut does not matter. */
function normalInline(content: readonly Inline[]): Inline[] {
  const result: Inline[] = [];
  for (const item of content) {
    if (item.type !== "text") {
      result.push(item);
      continue;
    }
    const marks = [...(item.marks ?? [])].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
    const last = result.at(-1);
    if (last?.type === "text" && JSON.stringify(last.marks ?? []) === JSON.stringify(marks)) {
      result[result.length - 1] = { ...last, text: last.text + item.text };
    } else result.push({ type: "text", text: item.text, ...(marks.length > 0 ? { marks } : {}) });
  }
  return result;
}

function normalBlock(block: Block): Block {
  switch (block.type) {
    case "paragraph":
    case "heading":
    case "verse":
      return { ...block, content: normalInline(block.content) };
    case "quote":
    case "callout":
      return { ...block, blocks: block.blocks.map(normalBlock) };
    case "list":
      return { ...block, items: block.items.map((item) => item.map(normalBlock)) };
    case "table":
      return {
        ...block,
        header: block.header.map(normalInline),
        rows: block.rows.map((row) => row.map(normalInline)),
      };
    default:
      return block;
  }
}

const normal = (document: ContentDocument) => ({
  ...document,
  blocks: document.blocks.map(normalBlock),
  footnotes: document.footnotes
    .map((note) => ({ ...note, blocks: note.blocks.map(normalBlock) }))
    .sort((a, b) => a.id.localeCompare(b.id)),
});

test("a chapter goes into the editor and comes back the same, with its ids", async () => {
  await fc.assert(
    fc.property(arbitraryDocument, (document) => {
      const node = toEditor(document);
      node.check();
      const result = fromEditor(node);
      expect(normal(result)).toEqual(normal(document));
      expect(documentSchema.safeParse(result).success).toBe(true);
    }),
    { numRuns: 400 },
  );
});

test("an empty chapter gives the writer a paragraph to start in", () => {
  const node = toEditor({ version: 1, blocks: [], footnotes: [] });
  expect(node.childCount).toBe(1);
  expect(node.firstChild!.type.name).toBe("paragraph");
});

test("empty containers and uneven tables become valid without losing their ids", () => {
  const document: ContentDocument = {
    version: 1,
    footnotes: [],
    blocks: [
      { id: "q", type: "quote", blocks: [] },
      { id: "l", type: "list", ordered: true, start: 4, items: [] },
      { id: "t", type: "table", header: [[], []], rows: [[[{ type: "text", text: "a" }]], [[], [], []]] },
      { id: "g", type: "gallery", items: [] },
    ],
  };
  const node = toEditor(document);
  node.check();
  const result = fromEditor(node);
  expect(result.blocks.map((block) => block.id)).toEqual(["q", "l", "t", "g"]);
  expect(result.blocks[1]).toMatchObject({ start: 4 });
  const table = result.blocks[2]!;
  expect(table.type === "table" && [table.header, ...table.rows].map((row) => row.length)).toEqual([3, 3, 3]);
});

test("footnotes come out in the order in which the text calls them", () => {
  const document: ContentDocument = {
    version: 1,
    blocks: [
      {
        id: "p",
        type: "paragraph",
        content: [
          { type: "footnoteRef", footnoteId: "b" },
          { type: "footnoteRef", footnoteId: "a" },
        ],
      },
    ],
    footnotes: ["orphan", "a", "b"].map((id) => ({
      id,
      blocks: [{ id: `n${id}`, type: "paragraph", content: [] }],
    })),
  };
  expect(fromEditor(toEditor(document)).footnotes.map((note) => note.id)).toEqual(["b", "a", "orphan"]);
});

test("blocks that never got an id are not given an invalid one", () => {
  const node = toEditor({ version: 1, blocks: [], footnotes: [] });
  expect(allBlocks(fromEditor(node, () => "made"))[0]!.id).toBe("made");
});
