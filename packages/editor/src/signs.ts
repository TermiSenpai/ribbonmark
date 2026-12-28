import type { Node } from "prosemirror-model";
import { type EditorState, Plugin } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";
import { noteOrder } from "./convert.ts";
import { schema } from "./schema.ts";

/** What is seen in the text without being part of it: hints in empty lines and numbers of footnotes. */
export function signs(placeholders: { empty: string; line: string }): Plugin {
  const { paragraph, footnote, footnoteRef } = schema.nodes;

  const numbers = (doc: Node): Decoration[] => {
    const order = new Map(noteOrder(doc).map((id, index) => [id, String(index + 1)]));
    if (order.size === 0) return [];
    const result: Decoration[] = [];
    doc.descendants((node, position) => {
      if (node.type !== footnote && node.type !== footnoteRef) return;
      const number = order.get(node.attrs.noteId) ?? "";
      result.push(Decoration.node(position, position + node.nodeSize, { "data-number": number }));
    });
    return result;
  };

  const hint = ({ doc, selection }: EditorState): Decoration[] => {
    const { $from, empty } = selection;
    const isNew =
      doc.childCount === 1 && doc.firstChild!.type === paragraph && doc.firstChild!.content.size === 0;
    if (isNew) return [Decoration.node(0, 2, { "data-placeholder": placeholders.empty })];
    if (!empty || $from.parent.type !== paragraph || $from.parent.content.size > 0) return [];
    return [Decoration.node($from.before(), $from.after(), { "data-placeholder": placeholders.line })];
  };

  return new Plugin<DecorationSet>({
    state: {
      init: (_, state) => DecorationSet.create(state.doc, numbers(state.doc)),
      apply: (transaction, before) =>
        transaction.docChanged ? DecorationSet.create(transaction.doc, numbers(transaction.doc)) : before,
    },
    props: {
      decorations(state) {
        return this.getState(state)?.add(state.doc, hint(state));
      },
    },
  });
}
