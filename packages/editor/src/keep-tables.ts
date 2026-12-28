import { Plugin } from "prosemirror-state";
import { schema } from "./schema.ts";

/** In our tables the heading is the first row and nothing else, wherever rows come and go. */
export function keepTables(): Plugin {
  const { table, table_header, table_cell } = schema.nodes;
  return new Plugin({
    appendTransaction(transactions, _before, after) {
      if (!transactions.some((transaction) => transaction.docChanged)) return null;
      const { tr } = after;
      after.doc.descendants((node, position) => {
        if (node.type !== table) return !node.isTextblock;
        node.forEach((row, rowOffset, index) => {
          const type = index === 0 ? table_header : table_cell;
          row.forEach((cell, cellOffset) => {
            if (cell.type !== type) tr.setNodeMarkup(position + rowOffset + cellOffset + 2, type, cell.attrs);
          });
        });
        return false;
      });
      return tr.docChanged ? tr : null;
    },
  });
}
