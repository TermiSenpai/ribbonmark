import { type EditorState, Plugin, PluginKey } from "prosemirror-state";
import { schema } from "./schema.ts";

/** What was typed after a slash in a line of its own, to choose a block to insert. */
export type Slash = { from: number; to: number; query: string };
type SlashState = { found: Slash | null; dismissed: boolean };

const slashKey = new PluginKey<SlashState>("slash");
const PATTERN = /^\/([\p{L}\p{N}\p{M} ]{0,24})$/u;

function find(state: EditorState): Slash | null {
  const { empty, $from } = state.selection;
  const { parent } = $from;
  if (!empty || parent.type !== schema.nodes.paragraph || $from.parentOffset !== parent.content.size)
    return null;
  const match = PATTERN.exec(parent.textBetween(0, parent.content.size, "\n", "\n"));
  return match && { from: $from.start(), to: $from.pos, query: match[1]! };
}

export function slashMenu(onKey: (event: KeyboardEvent) => boolean): Plugin {
  return new Plugin<SlashState>({
    key: slashKey,
    state: {
      init: () => ({ found: null, dismissed: false }),
      apply(transaction, before, _old, state) {
        const found = find(state);
        if (transaction.getMeta(slashKey) === "dismiss") return { found, dismissed: true };
        // It opens by typing, not by walking over a slash that was already there.
        if (!before.found && !transaction.docChanged) return { found: null, dismissed: false };
        return { found, dismissed: found !== null && before.dismissed };
      },
    },
    props: { handleKeyDown: (view, event) => slashIn(view.state) !== null && onKey(event) },
  });
}

export function slashIn(state: EditorState): Slash | null {
  const value = slashKey.getState(state);
  return value && !value.dismissed ? value.found : null;
}

export const dismissSlash = (state: EditorState) => state.tr.setMeta(slashKey, "dismiss");
