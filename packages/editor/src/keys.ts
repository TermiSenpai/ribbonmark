import { baseKeymap, chainCommands, exitCode, toggleMark } from "prosemirror-commands";
import { redo, undo } from "prosemirror-history";
import { undoInputRule } from "prosemirror-inputrules";
import { keymap } from "prosemirror-keymap";
import { liftListItem, sinkListItem, splitListItem } from "prosemirror-schema-list";
import type { Command, Plugin } from "prosemirror-state";
import { TextSelection } from "prosemirror-state";
import { addRowAfter, goToNextCell, isInTable } from "prosemirror-tables";
import { moveBlock, setTextType } from "./commands.ts";
import { schema } from "./schema.ts";

const { nodes, marks } = schema;

const newLine: Command = (state, dispatch) => {
  const { $from } = state.selection;
  if (!$from.parent.inlineContent) return false;
  const line = $from.parent.type === nodes.codeBlock ? schema.text("\n") : nodes.break.create();
  dispatch?.(state.tr.replaceSelectionWith(line).scrollIntoView());
  return true;
};

const newLineInCell: Command = (state, dispatch) => isInTable(state) && newLine(state, dispatch);

/** In verse and code Enter goes to the next line, and a second one at the end leaves them. */
const newLineInVerse: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const { parent } = $from;
  if (parent.type !== nodes.verse && parent.type !== nodes.codeBlock) return false;
  if (parent.content.size === 0) return setTextType("paragraph")(state, dispatch);
  const before = $from.nodeBefore;
  const isBlankEnd =
    empty &&
    $from.parentOffset === parent.content.size &&
    (before?.type === nodes.break || before?.text?.endsWith("\n"));
  if (!isBlankEnd) return newLine(state, dispatch);
  const tr = state.tr.delete($from.pos - 1, $from.pos);
  const after = tr.mapping.map($from.after());
  tr.insert(after, nodes.paragraph.create());
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView());
  return true;
};

/** At the start of a heading or verse, going back makes it a plain paragraph before joining it. */
const backToParagraph: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const { type } = $from.parent;
  const isSpecial = type === nodes.heading || type === nodes.verse || type === nodes.codeBlock;
  return empty && $from.parentOffset === 0 && isSpecial && setTextType("paragraph")(state, dispatch);
};

/** The next cell, with a new row after the last one. */
const nextCell: Command = (state, dispatch, view) => {
  if (goToNextCell(1)(state, dispatch)) return true;
  if (!view || !addRowAfter(state, dispatch)) return false;
  return goToNextCell(1)(view.state, dispatch);
};

export function writingKeys(): Plugin[] {
  return [
    keymap({
      "Mod-z": undo,
      "Mod-y": redo,
      "Mod-Shift-z": redo,
      "Mod-b": toggleMark(marks.bold),
      "Mod-i": toggleMark(marks.italic),
      "Mod-u": toggleMark(marks.underline),
      "Mod-Shift-x": toggleMark(marks.strike),
      "Mod-e": toggleMark(marks.code),
      "Mod-Alt-0": setTextType("paragraph"),
      "Mod-Alt-2": setTextType("heading", { level: 2 }),
      "Mod-Alt-3": setTextType("heading", { level: 3 }),
      "Mod-Alt-4": setTextType("heading", { level: 4 }),
      "Alt-ArrowUp": moveBlock(-1),
      "Alt-ArrowDown": moveBlock(1),
      "Mod-Enter": exitCode,
      "Shift-Enter": newLine,
      Enter: chainCommands(newLineInCell, newLineInVerse, splitListItem(nodes.listItem)),
      Backspace: chainCommands(undoInputRule, backToParagraph),
      // Outside lists and tables the Tab key goes on to the next control, as everywhere.
      Tab: chainCommands(nextCell, sinkListItem(nodes.listItem)),
      "Shift-Tab": chainCommands(goToNextCell(-1), liftListItem(nodes.listItem)),
    }),
    keymap(baseKeymap),
  ];
}
