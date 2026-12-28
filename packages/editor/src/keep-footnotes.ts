import type { Node } from "prosemirror-model";
import { Plugin, PluginKey } from "prosemirror-state";
import { schema } from "./schema.ts";

/** Footnotes whose call was deleted, in case it comes back: cutting and pasting is two steps. */
const removedNotes = new PluginKey<ReadonlyMap<string, Node>>("removed-footnotes");

/** A footnote exists as long as the text calls it. */
export function keepFootnotes(createId: () => string): Plugin {
  const { footnote, footnoteRef, paragraph } = schema.nodes;
  return new Plugin<ReadonlyMap<string, Node>>({
    key: removedNotes,
    state: {
      init: () => new Map(),
      apply: (transaction, removed) => transaction.getMeta(removedNotes) ?? removed,
    },
    appendTransaction(transactions, before, after) {
      if (!transactions.some((transaction) => transaction.docChanged)) return null;
      const calls = callsIn(after.doc);
      const notes = new Map<string, { node: Node; position: number }>();
      after.doc.forEach((node, position) => {
        if (node.type === footnote) notes.set(node.attrs.noteId, { node, position });
      });
      const orphans = [...notes].filter(([id]) => !calls.has(id));
      const wanted = [...calls].filter((id) => !notes.has(id));
      if (orphans.length === 0 && wanted.length === 0) return null;

      // A note that nothing called from the start came like that from a file: it is not ours to delete.
      const calledBefore = callsIn(before.doc);
      const removed = new Map(removedNotes.getState(after));
      const { tr } = after;
      for (const [id, { node, position }] of orphans.reverse()) {
        if (!calledBefore.has(id)) continue;
        removed.set(id, node);
        tr.delete(position, position + node.nodeSize);
      }
      for (const id of wanted) {
        const node = removed.get(id) ?? footnote.create({ noteId: id }, paragraph.create({ id: createId() }));
        removed.delete(id);
        tr.insert(tr.doc.content.size, node);
      }
      return tr.docChanged ? tr.setMeta(removedNotes, removed) : null;
    },
  });

  function callsIn(doc: Node): Set<string> {
    const calls = new Set<string>();
    doc.descendants((node) => {
      if (node.type === footnoteRef) calls.add(node.attrs.noteId);
    });
    return calls;
  }
}
