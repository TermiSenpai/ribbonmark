import type { CalloutKind } from "@app/content";
import {
  type Attrs,
  type Mark,
  type Node,
  NodeRange,
  type NodeType,
  type ResolvedPos,
} from "prosemirror-model";
import { liftListItem, wrapInList } from "prosemirror-schema-list";
import { type Command, NodeSelection, Selection, TextSelection, type Transaction } from "prosemirror-state";
import { findWrapping, liftTarget } from "prosemirror-transform";
import { blockNode, type NewBlock, noteOrder } from "./convert.ts";
import { safeHref, schema } from "./schema.ts";

const { nodes } = schema;
export type TextType = "paragraph" | "heading" | "verse" | "codeBlock";

/** Turns the chosen lines into another kind of text. They stay the same blocks, with their ids. */
export const setTextType =
  (name: TextType, attrs: Attrs = {}): Command =>
  (state, dispatch) => {
    const { from, to } = state.selection;
    const tr = state.tr.setBlockType(from, to, nodes[name], (node) => ({ ...attrs, id: node.attrs.id }));
    if (!tr.docChanged) return false;
    dispatch?.(tr.scrollIntoView());
    return true;
  };

/** Depth of the closest block of a type around the selection, or -1. */
export function depthOf($position: ResolvedPos, type: NodeType): number {
  for (let depth = $position.depth; depth > 0; depth--) {
    if ($position.node(depth).type === type) return depth;
  }
  return -1;
}

const toggleWrap =
  (type: NodeType, attrs: Attrs): Command =>
  (state, dispatch) => {
    const { $from, $to } = state.selection;
    const { tr } = state;
    const depth = depthOf($from, type);
    if (depth > 0) {
      const wrapper = $from.node(depth);
      const isSame = Object.entries(attrs).every(([name, value]) => wrapper.attrs[name] === value);
      if (isSame) {
        const range = new NodeRange(
          state.doc.resolve($from.start(depth)),
          state.doc.resolve($from.end(depth)),
          depth,
        );
        const target = liftTarget(range);
        if (target === null) return false;
        tr.lift(range, target);
      } else tr.setNodeMarkup($from.before(depth), null, { ...wrapper.attrs, ...attrs });
    } else {
      const range = $from.blockRange($to);
      const wrapping = range && findWrapping(range, type, attrs);
      if (!wrapping) return false;
      tr.wrap(range, wrapping);
    }
    dispatch?.(tr.scrollIntoView());
    return true;
  };

export const toggleQuote = toggleWrap(nodes.quote, {});
export const toggleCallout = (kind: CalloutKind) => toggleWrap(nodes.callout, { kind });

export const toggleList =
  (ordered: boolean): Command =>
  (state, dispatch) => {
    const { $from } = state.selection;
    const depth = depthOf($from, nodes.list);
    if (depth < 0) return wrapInList(nodes.list, { ordered })(state, dispatch);
    const list = $from.node(depth);
    if (list.attrs.ordered === ordered) return liftListItem(nodes.listItem)(state, dispatch);
    dispatch?.(state.tr.setNodeMarkup($from.before(depth), null, { ...list.attrs, ordered, start: null }));
    return true;
  };

/**
 * Puts a block where the cursor is: instead of an empty line, before a line when the cursor is at its start,
 * and otherwise after it. There is always somewhere to go on writing.
 */
export function insertNode(tr: Transaction, node: Node, cursor: "on" | "in" | "after"): boolean {
  const { selection } = tr;
  const { $to } = selection;
  let from = selection.to;
  let to = selection.to;
  if (!(selection instanceof NodeSelection && selection.node.isBlock)) {
    let depth = $to.depth;
    while (depth > 0) {
      const index = $to.indexAfter(depth - 1);
      if ($to.node(depth - 1).canReplaceWith(index, index, node.type)) break;
      depth--;
    }
    if (depth === 0) return false;
    const block = $to.node(depth);
    const isBlank = block.type === nodes.paragraph && block.content.size === 0;
    const isAtStart = selection.empty && $to.pos === $to.start(depth) && block.isTextblock;
    from = isBlank || isAtStart ? $to.before(depth) : $to.after(depth);
    to = isBlank ? $to.after(depth) : from;
  }
  tr.replaceWith(from, to, node);
  const end = from + node.nodeSize;
  const next = tr.doc.resolve(end).nodeAfter;
  if (!next || next.type === nodes.footnote) tr.insert(end, nodes.paragraph.create());
  tr.setSelection(
    cursor === "on"
      ? NodeSelection.create(tr.doc, from)
      : Selection.near(tr.doc.resolve(cursor === "in" ? from + 1 : end), 1),
  ).scrollIntoView();
  return true;
}

export const insertBlock =
  (block: NewBlock): Command =>
  (state, dispatch) => {
    const { tr } = state;
    const node = blockNode(block);
    if (!insertNode(tr, node, node.isAtom && node.type !== nodes.sceneBreak ? "on" : "after")) return false;
    dispatch?.(tr);
    return true;
  };

/** The first row is the heading. */
export const insertTable =
  (rows: number, columns: number): Command =>
  (state, dispatch) => {
    const { tr } = state;
    const row = () => Array.from({ length: columns }, () => []);
    const table = blockNode({ type: "table", header: row(), rows: Array.from({ length: rows - 1 }, row) });
    if (!insertNode(tr, table, "in")) return false;
    dispatch?.(tr);
    return true;
  };

/** Calls a new footnote and goes to write it. */
export const insertFootnote =
  (createId: () => string): Command =>
  (state, dispatch) => {
    const { $to, to } = state.selection;
    const isInNote = depthOf($to, nodes.footnote) > 0;
    if (isInNote || !$to.parent.canReplaceWith($to.index(), $to.index(), nodes.footnoteRef)) return false;
    const noteId = createId();
    const tr = state.tr.insert(to, nodes.footnoteRef.create({ noteId }));
    const place = footnotePlace(tr.doc, noteId);
    tr.insert(place, nodes.footnote.create({ noteId }, nodes.paragraph.create()));
    dispatch?.(tr.setSelection(TextSelection.create(tr.doc, place + 2)).scrollIntoView());
    return true;
  };

/** Footnotes go in the order in which the text calls them. */
function footnotePlace(doc: Node, noteId: string): number {
  const order = noteOrder(doc);
  const later = new Set(order.slice(order.indexOf(noteId) + 1));
  let place = doc.content.size;
  doc.forEach((node, position) => {
    if (node.type === nodes.footnote && place === doc.content.size && later.has(node.attrs.noteId)) {
      place = position;
    }
  });
  return place;
}

/** Changes places with the block above or below, inside the same quote, letter or list. */
export const moveBlock =
  (step: -1 | 1): Command =>
  (state, dispatch) => {
    const { $from, $to } = state.selection;
    const range = $from.blockRange($to, (parent) => {
      if (parent.type === nodes.table || parent.type === nodes.table_row) return false;
      return !(parent.type === nodes.listItem && parent.childCount === 1);
    });
    if (!range) return false;
    const index = step < 0 ? range.startIndex - 1 : range.endIndex;
    const sibling = range.parent.maybeChild(index);
    if (!sibling || sibling.type === nodes.footnote || range.parent.type === nodes.footnote) return false;
    const { tr } = state;
    if (step < 0) {
      tr.delete(range.start - sibling.nodeSize, range.start);
      tr.insert(range.end - sibling.nodeSize, sibling);
    } else {
      tr.delete(range.end, range.end + sibling.nodeSize);
      tr.insert(range.start, sibling);
    }
    dispatch?.(tr.scrollIntoView());
    return true;
  };

/** The link around the cursor, with the text it covers. */
export function linkAt($position: ResolvedPos): { mark: Mark; from: number; to: number } | null {
  const { parent } = $position;
  const start = $position.start();
  const at = (node: Node | null) => node?.marks.find((mark) => mark.type === schema.marks.link);
  const mark = at($position.nodeAfter) ?? at($position.nodeBefore);
  if (!mark) return null;
  let found: { mark: Mark; from: number; to: number } | null = null;
  let run: { from: number; to: number } | null = null;
  parent.forEach((node, offset) => {
    if (!mark.isInSet(node.marks)) {
      run = null;
      return;
    }
    const to = start + offset + node.nodeSize;
    run = run ? { ...run, to } : { from: start + offset, to };
    if (run.from <= $position.pos && to >= $position.pos) found = { mark, ...run };
  });
  return found;
}

/** Links the chosen words, or changes the link that the cursor is in. `null` takes it off. */
export const setLink =
  (address: string | null): Command =>
  (state, dispatch) => {
    const { selection, tr } = state;
    const { link } = schema.marks;
    const around = linkAt(selection.$from);
    const { from, to } = selection.empty && around ? around : selection;
    const href = address === null ? null : safeHref(address);
    if (address !== null && !href) return false;
    if (from === to) {
      if (!href || !selection.$from.parent.type.allowsMarkType(link)) return false;
      tr.insert(from, schema.text(address!.trim(), [link.create({ href })]));
    } else {
      tr.removeMark(from, to, link);
      if (href) tr.addMark(from, to, link.create({ href }));
    }
    dispatch?.(tr.scrollIntoView());
    return true;
  };

/** Says in which language the chosen words are, so that they are read aloud and cut well. */
export const setLanguage =
  (lang: string | null): Command =>
  (state, dispatch) => {
    const { from, to, empty } = state.selection;
    if (empty) return false;
    const tr = state.tr.removeMark(from, to, schema.marks.language);
    if (lang) tr.addMark(from, to, schema.marks.language.create({ lang }));
    dispatch?.(tr);
    return true;
  };
