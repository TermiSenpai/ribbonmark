import { cx, IconButton, iconButtonClass, Menu, type MenuItem, useRoving } from "@app/ui";
import {
  Bold,
  Ellipsis,
  Heading,
  Italic,
  Languages,
  Link,
  List,
  type LucideIcon,
  Pilcrow,
  Plus,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react";
import { toggleMark } from "prosemirror-commands";
import { redo, redoDepth, undo, undoDepth } from "prosemirror-history";
import type { MarkType } from "prosemirror-model";
import type { Command, EditorState } from "prosemirror-state";
import type { ReactNode } from "react";
import type { ChapterEditor } from "./chapter-editor.ts";
import { depthOf, setTextType, toggleList, toggleQuote } from "./commands.ts";
import styles from "./editor.module.css";
import { insertionIcons } from "./insertions.tsx";
import { type EditorLabels, type Insertion, insertions } from "./labels.ts";
import { schema } from "./schema.ts";
import { useEditorState } from "./use-editor.ts";

const { marks, nodes } = schema;

const hasMark = ({ selection, doc, storedMarks }: EditorState, type: MarkType) =>
  selection.empty
    ? !!type.isInSet(storedMarks ?? selection.$from.marks())
    : doc.rangeHasMark(selection.from, selection.to, type);

/** The tools of the text: above it, or at the bottom of the screen on phones with the ones used most. */
export function EditorToolbar({
  editor,
  labels,
  compact,
  onInsert,
  onLink,
  onLanguage,
}: {
  editor: ChapterEditor;
  labels: EditorLabels;
  compact: boolean;
  onInsert: (name: Insertion) => void;
  onLink: () => void;
  onLanguage: () => void;
}) {
  const state = useEditorState(editor);
  const { $from } = state.selection;
  const { ref, ...roving } = useRoving<HTMLDivElement>();
  const icon = (Icon: LucideIcon) => <Icon size="1.25rem" aria-hidden />;
  const small = (Icon: LucideIcon) => <Icon size="1.125rem" aria-hidden />;
  const button = (
    label: string,
    Icon: LucideIcon,
    command: Command,
    { pressed, shortcut, disabled }: { pressed?: boolean; shortcut?: string; disabled?: boolean } = {},
  ) => (
    <IconButton
      key={label}
      label={label}
      aria-pressed={pressed}
      {...(shortcut ? { shortcut } : {})}
      disabled={disabled}
      onClick={() => editor.perform(command)}
    >
      {icon(Icon)}
    </IconButton>
  );
  const insertion = (name: Insertion): MenuItem => ({
    id: name,
    label: labels.insertions[name],
    icon: small(insertionIcons[name]),
    onSelect: () => onInsert(name),
  });
  const insertButton = (name: Insertion) => (
    <IconButton key={name} label={labels.insertions[name]} onClick={() => onInsert(name)}>
      {icon(insertionIcons[name])}
    </IconButton>
  );
  const mark = (label: string, Icon: LucideIcon, type: MarkType): MenuItem => ({
    id: type.name,
    label,
    icon: small(Icon),
    checked: hasMark(state, type),
    onSelect: () => editor.perform(toggleMark(type)),
  });

  const { parent } = $from;
  const level = parent.type === nodes.heading ? parent.attrs.level : null;
  const headings = ([2, 3, 4] as const).map(
    (value): MenuItem => ({
      id: `heading${value}`,
      label: labels.insertions[`heading${value}`],
      icon: small(insertionIcons[`heading${value}`]),
      checked: level === value,
      onSelect: () => editor.perform(setTextType("heading", { level: value })),
    }),
  );
  const undoButton = button(labels.undo, Undo2, undo, {
    shortcut: "Control+Z",
    disabled: undoDepth(state) === 0,
  });
  const redoButton = button(labels.redo, Redo2, redo, {
    shortcut: "Control+Y",
    disabled: redoDepth(state) === 0,
  });
  const headingMenu = (
    <Menu
      key="headings"
      label={labels.textType}
      className={cx(iconButtonClass(), level && styles.active)}
      items={[
        {
          id: "paragraph",
          label: labels.paragraph,
          icon: small(Pilcrow),
          checked: parent.type === nodes.paragraph,
          onSelect: () => editor.perform(setTextType("paragraph")),
        },
        ...headings,
      ]}
    >
      {icon(Heading)}
    </Menu>
  );
  const bold = button(labels.bold, Bold, toggleMark(marks.bold), {
    pressed: hasMark(state, marks.bold),
    shortcut: "Control+B",
  });
  const italic = button(labels.italic, Italic, toggleMark(marks.italic), {
    pressed: hasMark(state, marks.italic),
    shortcut: "Control+I",
  });
  const quote = button(labels.insertions.quote, Quote, toggleQuote, {
    pressed: depthOf($from, nodes.quote) > 0,
  });
  const list = button(labels.insertions.bulletList, List, toggleList(false), {
    pressed: depthOf($from, nodes.list) > 0,
  });
  const linkButton = (
    <IconButton key="link" label={labels.link} shortcut="Control+K" onClick={onLink}>
      {icon(Link)}
    </IconButton>
  );
  const others = (names: readonly Insertion[]): MenuItem[] => names.map(insertion);
  const formats: MenuItem[] = [
    mark(labels.underline, Underline, marks.underline),
    mark(labels.strike, Strikethrough, marks.strike),
    { id: "language", label: labels.language, icon: small(Languages), onSelect: onLanguage },
  ];
  const menu = (label: string, Icon: LucideIcon, items: MenuItem[]) => (
    <Menu key={label} label={label} className={iconButtonClass()} items={items}>
      {icon(Icon)}
    </Menu>
  );

  const tools: ReactNode[] = compact
    ? [
        menu(labels.insert, Plus, others(insertions.filter((name) => !name.startsWith("heading")))),
        headingMenu,
        bold,
        italic,
        quote,
        insertButton("image"),
        undoButton,
        menu(labels.more, Ellipsis, [
          { id: "redo", label: labels.redo, icon: small(Redo2), onSelect: () => editor.perform(redo) },
          "separator",
          { id: "link", label: labels.link, icon: small(Link), onSelect: onLink },
          ...formats,
        ]),
      ]
    : [
        undoButton,
        redoButton,
        headingMenu,
        bold,
        italic,
        quote,
        list,
        linkButton,
        ...(["image", "video", "audio", "gallery"] as const).map(insertButton),
        menu(labels.more, Ellipsis, [
          ...formats,
          "separator",
          ...others([
            "orderedList",
            "sceneBreak",
            "footnote",
            "verse",
            "table",
            "letter",
            "chat",
            "system",
            "author-note",
            "spoiler",
            "details",
            "code",
          ]),
        ]),
      ];

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label={labels.toolbar}
      className={styles.toolbar}
      data-compact={compact || undefined}
      // Pressing a tool must not take the cursor out of the text.
      onMouseDown={(event) => event.preventDefault()}
      {...roving}
    >
      {tools}
    </div>
  );
}
