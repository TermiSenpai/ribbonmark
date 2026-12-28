import type { Node } from "prosemirror-model";
import { type EditorState, Plugin, type Transaction } from "prosemirror-state";

type Place = { node: Node; position: number };

/**
 * Positions, notes and bookmarks point at block ids, so each block has one and only one block has it.
 * When two blocks end up with the same id, the one that was there before keeps it.
 */
export function keepIds(createId: () => string): Plugin {
  return new Plugin({
    appendTransaction(transactions, before, after) {
      if (!transactions.some((transaction) => transaction.docChanged)) return null;
      const places = new Map<string, Place[]>();
      const missing: Place[] = [];
      after.doc.descendants((node, position) => {
        if (node.type.spec.attrs && "id" in node.type.spec.attrs) {
          const id = node.attrs.id as string | null;
          const place = { node, position };
          if (!id) missing.push(place);
          else if (places.has(id)) places.get(id)!.push(place);
          else places.set(id, [place]);
        }
        return !node.isTextblock;
      });
      for (const [id, shared] of places) {
        if (shared.length === 1) continue;
        const owner = original(id, shared, before, transactions);
        missing.push(...shared.filter((place) => place !== owner));
      }
      if (missing.length === 0) return null;
      const { tr } = after;
      for (const { position } of missing.sort((a, b) => a.position - b.position)) {
        tr.setNodeAttribute(position, "id", createId());
      }
      return tr;
    },
  });
}

function original(
  id: string,
  shared: readonly Place[],
  before: EditorState,
  transactions: readonly Transaction[],
): Place {
  let position = -1;
  before.doc.descendants((node, at) => {
    if (node.attrs.id === id) position = at;
    return position < 0 && !node.isTextblock;
  });
  if (position >= 0) {
    for (const { mapping } of transactions) position = mapping.map(position, 1);
  }
  const same = shared.find((place) => place.position === position);
  // An empty line opened above a paragraph is the new one, even if it took the place of the old one.
  if (same && !isEmptyText(same.node)) return same;
  return shared.find(({ node }) => !isEmptyText(node)) ?? shared[0]!;
}

const isEmptyText = (node: Node) => node.isTextblock && node.content.size === 0;
