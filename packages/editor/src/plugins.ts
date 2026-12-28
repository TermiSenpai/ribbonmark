import { dropCursor } from "prosemirror-dropcursor";
import { gapCursor } from "prosemirror-gapcursor";
import { history } from "prosemirror-history";
import { Plugin } from "prosemirror-state";
import { tableEditing } from "prosemirror-tables";
import { writingRules } from "./input-rules.ts";
import { keepFootnotes } from "./keep-footnotes.ts";
import { keepIds } from "./keep-ids.ts";
import { keepTables } from "./keep-tables.ts";
import { writingKeys } from "./keys.ts";
import { cleanPastedHtml } from "./paste.ts";

/** Everything that makes the text behave, without anything that is seen. */
export function writingPlugins({ createId }: { createId: () => string }): Plugin[] {
  return [
    writingRules(),
    ...writingKeys(),
    history(),
    dropCursor({ width: 3, class: "drop-cursor", color: false }),
    gapCursor(),
    tableEditing(),
    keepFootnotes(createId),
    keepTables(),
    keepIds(createId),
    new Plugin({ props: { transformPastedHTML: cleanPastedHtml } }),
  ];
}
