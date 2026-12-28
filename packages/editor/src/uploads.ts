import { type EditorState, Plugin, PluginKey } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";
import { schema } from "./schema.ts";

type Change = { add: { id: string; position: number } } | { remove: string };

const uploadsKey = new PluginKey<DecorationSet>("uploads");

/** Holds the place of the files that are on their way while the text around them changes. */
export function uploadPlaces(draw: (id: string) => HTMLElement, onRemove: (id: string) => void): Plugin {
  return new Plugin<DecorationSet>({
    key: uploadsKey,
    state: {
      init: () => DecorationSet.empty,
      apply(transaction, before) {
        const places = before.map(transaction.mapping, transaction.doc);
        const change = transaction.getMeta(uploadsKey) as Change | undefined;
        if (!change) return places;
        if ("remove" in change) return places.remove(findIn(places, change.remove));
        const { id, position } = change.add;
        const place = Decoration.widget(position, () => draw(id), {
          id,
          key: `upload-${id}`,
          // The ones asked for later go after.
          side: places.find().length + 1,
          stopEvent: () => true,
          ignoreSelection: true,
          destroy: () => onRemove(id),
        });
        return places.add(transaction.doc, [place]);
      },
    },
    props: {
      decorations(state) {
        return this.getState(state);
      },
    },
  });
}

const findIn = (places: DecorationSet, id: string) =>
  places.find(undefined, undefined, (spec) => spec.id === id);

export const placeOf = (state: EditorState, id: string) =>
  findIn(uploadsKey.getState(state)!, id)[0]?.from ?? null;

export const addPlace = (state: EditorState, id: string) =>
  state.tr.setMeta(uploadsKey, { add: { id, position: nextPlace(state) } } satisfies Change);

export const removePlace = (state: EditorState, id: string) =>
  state.tr.setMeta(uploadsKey, { remove: id } satisfies Change);

/** Between blocks: before an empty line, and otherwise after the one where the cursor is. */
function nextPlace(state: EditorState): number {
  const { $to, to } = state.selection;
  let depth = $to.depth;
  while (depth > 0) {
    const index = $to.indexAfter(depth - 1);
    if ($to.node(depth - 1).canReplaceWith(index, index, schema.nodes.media)) break;
    depth--;
  }
  if (depth === 0) return to;
  const block = $to.node(depth);
  const isBlank = block.type === schema.nodes.paragraph && block.content.size === 0;
  return isBlank ? $to.before(depth) : $to.after(depth);
}
