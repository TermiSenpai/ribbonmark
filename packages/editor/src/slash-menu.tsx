import { type CSSProperties, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { ChapterEditor } from "./chapter-editor.ts";
import styles from "./editor.module.css";
import { findInsertions, insertionIcons } from "./insertions.tsx";
import type { EditorLabels, Insertion } from "./labels.ts";
import { useEditorState } from "./use-editor.ts";

/** What can be put in an empty line, chosen by typing after a slash. The focus never leaves the text. */
export function SlashMenu({
  editor,
  labels,
  onChoose,
}: {
  editor: ChapterEditor;
  labels: EditorLabels;
  onChoose: (name: Insertion) => void;
}) {
  useEditorState(editor);
  const slash = editor.slash();
  const query = slash?.query ?? null;
  const [chosen, setChosen] = useState({ query, index: 0 });
  if (chosen.query !== query) setChosen({ query, index: 0 });
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const found = query === null ? [] : findInsertions(query, labels);
  const isOpen = found.length > 0;
  const current = found[chosen.index];
  const choose = (name: Insertion) => {
    editor.clearSlash();
    onChoose(name);
  };

  useLayoutEffect(() => {
    editor.onSlashKey = (event) => {
      if (!isOpen || event.isComposing) return false;
      const steps: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
      const step = steps[event.key];
      if (step) setChosen({ query, index: (chosen.index + step + found.length) % found.length });
      else if (event.key === "Enter" || event.key === "Tab") choose(current!);
      else if (event.key === "Escape") editor.dismissSlash();
      else return false;
      event.preventDefault();
      event.stopPropagation();
      return true;
    };
    return () => {
      editor.onSlashKey = () => false;
    };
  });

  useLayoutEffect(() => {
    const element = list.current;
    const box = editor.cursorBox();
    if (found.length === 0 || !element || !box) return;
    const parent = element.offsetParent!.getBoundingClientRect();
    const isAbove =
      box.bottom + element.offsetHeight + 8 > window.innerHeight - 64 && box.top > element.offsetHeight;
    const top = isAbove ? box.top - element.offsetHeight - 8 : box.bottom + 8;
    setPlace({ top: top - parent.top, left: 0 });
  }, [editor, found.length]);

  // The text stays in control, and tells what is chosen in the list.
  useEffect(() => {
    const text = list.current?.parentElement?.querySelector(".ProseMirror");
    if (!text || !isOpen) return;
    text.setAttribute("aria-controls", id);
    text.setAttribute("aria-activedescendant", `${id}-${current}`);
    list.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
    return () => {
      text.removeAttribute("aria-controls");
      text.removeAttribute("aria-activedescendant");
    };
  }, [id, isOpen, current]);

  if (!isOpen) return null;
  return (
    <div
      ref={list}
      id={id}
      role="listbox"
      aria-label={labels.insert}
      tabIndex={-1}
      className={styles.slash}
      data-placed={place !== null}
      style={{ "--top": `${place?.top ?? 0}px` } as CSSProperties}
      onMouseDown={(event) => event.preventDefault()}
    >
      {found.map((name, index) => {
        const Icon = insertionIcons[name];
        return (
          // biome-ignore lint/a11y/useKeyWithClickEvents: the keys are handled in the text, which keeps the focus.
          <div
            key={name}
            id={`${id}-${name}`}
            role="option"
            tabIndex={-1}
            aria-selected={index === chosen.index}
            className={styles.option}
            onPointerMove={() => index !== chosen.index && setChosen({ query, index })}
            onClick={() => choose(name)}
          >
            <Icon size="1.125rem" aria-hidden />
            {labels.insertions[name]}
          </div>
        );
      })}
    </div>
  );
}
