import type { Block, ContentDocument } from "@app/content";
import type { Node } from "prosemirror-model";
import { EditorState, TextSelection, type Transaction } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { fromEditor, toEditor } from "../src/convert.ts";
import { writingPlugins } from "../src/plugins.ts";

export const p = (id: string, text: string): Block => ({
  id,
  type: "paragraph",
  content: text ? [{ type: "text", text }] : [],
});

export function find(doc: Node, id: string): number {
  let found = -1;
  doc.descendants((node, position) => {
    if (node.attrs.id === id && found < 0) found = position;
  });
  return found;
}

/** An editor in a page, used as a person would: with keys, typing and pasting. */
export function openEditor(document: Partial<ContentDocument> = {}) {
  let count = 0;
  const place = globalThis.document.body.appendChild(globalThis.document.createElement("div"));
  const view = new EditorView(place, {
    state: EditorState.create({
      doc: toEditor({ version: 1, blocks: [], footnotes: [], ...document }),
      plugins: writingPlugins({ createId: () => `new${++count}` }),
    }),
  });
  const editor = {
    view,
    at(id: string, offset = 0) {
      const { state } = view;
      view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, find(state.doc, id) + 1 + offset)));
      return editor;
    },
    select(id: string, from: number, to: number) {
      const { state } = view;
      const start = find(state.doc, id) + 1;
      view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, start + from, start + to)));
      return editor;
    },
    type(text: string) {
      for (const letter of text) {
        const { from, to } = view.state.selection;
        const insert = () => view.state.tr.insertText(letter, from, to);
        if (!view.someProp("handleTextInput", (handle) => handle(view, from, to, letter, insert))) {
          view.dispatch(insert());
        }
      }
      return editor;
    },
    press(key: string, keys: KeyboardEventInit = {}) {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...keys });
      view.someProp("handleKeyDown", (handle) => handle(view, event));
      return editor;
    },
    paste(html: string) {
      // jsdom has no clipboard, and the text is what matters here.
      view.pasteHTML(html, new Event("paste") as ClipboardEvent);
      return editor;
    },
    run(command: (state: EditorState, dispatch: (tr: Transaction) => void) => boolean) {
      const done = command(view.state, view.dispatch);
      return done;
    },
    blocks: () => fromEditor(view.state.doc).blocks,
    /** The chapter without its ids, to read it at a glance. */
    shape: () => fromEditor(view.state.doc).blocks.map(shapeOf),
    document: () => fromEditor(view.state.doc),
  };
  return editor;
}

type Shape = string | [string, ...unknown[]];

function shapeOf(block: Block): Shape {
  const inline = (content: Extract<Block, { type: "paragraph" }>["content"]) =>
    content
      .map((item) =>
        item.type === "break"
          ? "/"
          : item.type === "footnoteRef"
            ? "†"
            : (item.marks ?? []).reduce((text, mark) => `<${mark.type}>${text}</>`, item.text),
      )
      .join("");
  switch (block.type) {
    case "paragraph":
      return inline(block.content);
    case "heading":
      return [`h${block.level}`, inline(block.content)];
    case "verse":
      return ["verse", inline(block.content)];
    case "code":
      return ["code", block.text];
    case "quote":
      return ["quote", ...block.blocks.map(shapeOf)];
    case "callout":
      return [block.kind, ...block.blocks.map(shapeOf)];
    case "list":
      return [block.ordered ? "ol" : "ul", ...block.items.map((item) => item.map(shapeOf))];
    case "table":
      return ["table", ...[block.header, ...block.rows].map((row) => row.map(inline))];
    default:
      return [block.type];
  }
}
