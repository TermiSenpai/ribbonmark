import { InputRule, inputRules } from "prosemirror-inputrules";
import type { Attrs, MarkType } from "prosemirror-model";
import type { Plugin } from "prosemirror-state";
import { insertNode, setTextType, type TextType, toggleList, toggleQuote } from "./commands.ts";
import { schema } from "./schema.ts";

/** Signs at the start of a paragraph that say what it is. */
function startOfLine(pattern: RegExp, command: (match: RegExpMatchArray) => ReturnType<typeof setTextType>) {
  return new InputRule(pattern, (state, match, start, end) => {
    if (state.selection.$from.parent.type !== schema.nodes.paragraph) return null;
    const cleared = state.apply(state.tr.delete(start, end));
    let result = null;
    // The command works on the line without its signs, and both changes are undone together.
    command(match)(cleared, (change) => {
      result = state.tr.delete(start, end);
      for (const step of change.steps) result.step(step);
    });
    return result;
  });
}

const textType = (pattern: RegExp, name: TextType, attrs?: Attrs) =>
  startOfLine(pattern, () => setTextType(name, attrs));

const sceneBreak = (pattern: RegExp) =>
  new InputRule(pattern, (state, _match, start, end) => {
    const { parent, depth } = state.selection.$from;
    if (parent.type !== schema.nodes.paragraph || depth !== 1) return null;
    const tr = state.tr.delete(start, end);
    return insertNode(tr, schema.nodes.sceneBreak.create(), "after") ? tr : null;
  });

/** Signs around some words. The last one is not in the text yet when the rule runs. */
function around(sign: string, type: MarkType) {
  const [first] = sign;
  const escaped = sign.replaceAll(/[*`~]/g, "\\$&");
  const inside = first === "*" ? "[^*]" : `[^${first}]`;
  const edge = inside.replace("]", "\\s]");
  const pattern = new RegExp(`(?:^|[^\\w${first}])${escaped}(${edge}(?:${inside}*${edge})?)${escaped}$`);
  return new InputRule(pattern, (state, match, start, end) => {
    const words = match[1]!;
    const lead = match[0].length - words.length - sign.length * 2;
    const from = start + lead;
    if (!state.doc.resolve(from).parent.type.allowsMarkType(type)) return null;
    return state.tr
      .delete(end - (sign.length - 1), end)
      .delete(from, from + sign.length)
      .addMark(from, from + words.length, type.create())
      .removeStoredMark(type);
  });
}

export function writingRules(): Plugin {
  const { marks } = schema;
  return inputRules({
    rules: [
      textType(/^#{1,2}\s$/, "heading", { level: 2 }),
      textType(/^###\s$/, "heading", { level: 3 }),
      textType(/^####\s$/, "heading", { level: 4 }),
      textType(/^```\s$/, "codeBlock"),
      startOfLine(/^>\s$/, () => toggleQuote),
      startOfLine(/^[-+*]\s$/, () => toggleList(false)),
      startOfLine(/^(\d{1,3})[.)]\s$/, (match) => (state, dispatch) => {
        const start = Number(match[1]);
        return toggleList(true)(state, (tr) => {
          const { $from } = tr.selection;
          if (start !== 1) tr.setNodeAttribute($from.before($from.depth - 2), "start", start);
          dispatch?.(tr);
        });
      }),
      sceneBreak(/^\*\*\*$/),
      sceneBreak(/^—-$/),
      around("**", marks.bold),
      around("*", marks.italic),
      around("_", marks.italic),
      around("~~", marks.strike),
      around("`", marks.code),
      new InputRule(/--$/, "—"),
      new InputRule(/<<$/, "«"),
      new InputRule(/>>$/, "»"),
    ],
  });
}
