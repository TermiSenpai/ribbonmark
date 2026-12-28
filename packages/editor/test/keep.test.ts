import type { Block, ContentDocument } from "@app/content";
import { joinBackward, splitBlock } from "prosemirror-commands";
import { history, undo } from "prosemirror-history";
import type { Node } from "prosemirror-model";
import { EditorState, TextSelection, type Transaction } from "prosemirror-state";
import { expect, test } from "vitest";
import { fromEditor, toEditor } from "../src/convert.ts";
import { keepFootnotes } from "../src/keep-footnotes.ts";
import { keepIds } from "../src/keep-ids.ts";
import { keepTables } from "../src/keep-tables.ts";
import { schema } from "../src/schema.ts";

const p = (id: string, text: string): Block => ({
  id,
  type: "paragraph",
  content: text ? [{ type: "text", text }] : [],
});

function start(document: Partial<ContentDocument>) {
  let count = 0;
  const createId = () => `new${++count}`;
  let state = EditorState.create({
    doc: toEditor({ version: 1, blocks: [], footnotes: [], ...document }),
    plugins: [history(), keepFootnotes(createId), keepTables(), keepIds(createId)],
  });
  const apply = (tr: Transaction) => {
    state = state.applyTransaction(tr).state;
    state.doc.check();
  };
  return {
    apply,
    get state() {
      return state;
    },
    /** Puts the cursor `offset` letters into the block with this id. */
    at(id: string, offset: number) {
      apply(state.tr.setSelection(TextSelection.create(state.doc, find(state.doc, id) + 1 + offset)));
    },
    run(command: (state: EditorState, dispatch: (tr: Transaction) => void) => boolean) {
      expect(command(state, apply)).toBe(true);
    },
    ids: () => fromEditor(state.doc).blocks.map((block) => block.id),
    texts: () => state.doc.children.map((node) => node.textContent),
  };
}

function find(doc: Node, id: string): number {
  let found = -1;
  doc.descendants((node, position) => {
    if (node.attrs.id === id && found < 0) found = position;
  });
  return found;
}

test("a new chapter gives an id to its first paragraph as soon as something is written", () => {
  const editor = start({});
  editor.apply(editor.state.tr.insertText("Hola", 1));
  expect(editor.ids()).toEqual(["new1"]);
});

test("cutting a paragraph leaves its id in the first half", () => {
  const editor = start({ blocks: [p("a", "Uno dos"), p("b", "Tres")] });
  editor.at("a", 3);
  editor.run(splitBlock);
  expect(editor.texts()).toEqual(["Uno", " dos", "Tres"]);
  expect(editor.ids()).toEqual(["a", "new1", "b"]);
});

test("opening a line above a paragraph does not take its id away", () => {
  const editor = start({ blocks: [p("a", "Uno")] });
  editor.at("a", 0);
  editor.run(splitBlock);
  expect(editor.texts()).toEqual(["", "Uno"]);
  expect(editor.ids()).toEqual(["new1", "a"]);
});

test("a copy pasted above the original gets the new id", () => {
  const editor = start({ blocks: [p("a", "Uno"), p("b", "Dos")] });
  const copy = editor.state.doc.child(1);
  editor.apply(editor.state.tr.insert(0, copy));
  expect(editor.texts()).toEqual(["Dos", "Uno", "Dos"]);
  expect(editor.ids()).toEqual(["new1", "a", "b"]);
});

test("a paragraph that is cut and pasted keeps its id", () => {
  const editor = start({ blocks: [p("a", "Uno"), p("b", "Dos")] });
  const moved = editor.state.doc.child(0);
  editor.apply(editor.state.tr.delete(0, moved.nodeSize));
  editor.apply(editor.state.tr.insert(editor.state.doc.content.size, moved));
  expect(editor.ids()).toEqual(["b", "a"]);
});

test("joining two paragraphs and undoing it gives both ids back", () => {
  const editor = start({ blocks: [p("a", "Uno"), p("b", "Dos")] });
  editor.at("b", 0);
  editor.run(joinBackward);
  expect(editor.ids()).toEqual(["a"]);
  editor.run(undo);
  expect(editor.ids()).toEqual(["a", "b"]);
});

const withNote: Partial<ContentDocument> = {
  blocks: [
    {
      id: "a",
      type: "paragraph",
      content: [
        { type: "text", text: "Uno" },
        { type: "footnoteRef", footnoteId: "1" },
      ],
    },
    p("b", "Dos"),
  ],
  footnotes: [{ id: "1", blocks: [p("n", "La nota")] }],
};

test("a footnote goes away with its call, and comes back with it", () => {
  const editor = start(withNote);
  const call = editor.state.doc.nodeAt(4)!;
  editor.apply(editor.state.tr.delete(4, 5));
  expect(fromEditor(editor.state.doc).footnotes).toEqual([]);
  // Cut in one place and pasted in another.
  editor.apply(editor.state.tr.insert(find(editor.state.doc, "b") + 1, call));
  expect(fromEditor(editor.state.doc).footnotes).toEqual(withNote.footnotes);
});

test("a new call brings an empty footnote to write in", () => {
  const editor = start({ blocks: [p("a", "Uno")] });
  editor.apply(editor.state.tr.insert(4, schema.nodes.footnoteRef.create({ noteId: "x" })));
  expect(fromEditor(editor.state.doc).footnotes).toMatchObject([
    { id: "x", blocks: [{ type: "paragraph", content: [] }] },
  ]);
});

test("the first row of a table is always its heading", () => {
  const cell = (text: string) => [{ type: "text" as const, text }];
  const editor = start({
    blocks: [{ id: "t", type: "table", header: [cell("a")], rows: [[cell("b")], [cell("c")]] }],
  });
  const row = editor.state.doc.child(0).child(0);
  editor.apply(editor.state.tr.delete(1, 1 + row.nodeSize));
  expect(editor.state.doc.child(0).child(0).child(0).type).toBe(schema.nodes.table_header);
  expect(fromEditor(editor.state.doc).blocks[0]).toMatchObject({ header: [cell("b")], rows: [[cell("c")]] });
});
