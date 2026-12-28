import {
  BookA,
  Copy,
  Headphones,
  Languages,
  MessageSquarePlus,
  MessageSquareText,
  Trash2,
} from "lucide-react";
import { type CSSProperties, useLayoutEffect, useState } from "react";
import { useRoving } from "../use-roving.ts";
import { IconButton } from "./button.tsx";
import styles from "./selection-bar.module.css";

const GAP = 10;
/** The upper bar of the reader, which this one must not cover. */
const TOP_BAR = 64;

/** What can be done with a passage. It sits next to it, or at the bottom of the screen under a finger. */
export function SelectionBar<T extends string>({
  box,
  label,
  colors,
  color,
  onColor,
  note,
  onCopy,
  onSpeak,
  onDefine,
  onTranslate,
  onRemove,
  labels,
}: {
  /** The passage, in pixels of the window. */
  box: { top: number; bottom: number; left: number; right: number };
  label: string;
  colors: { value: T; label: string; shortcut: string }[];
  /** Colour it already has. */
  color?: T | null | undefined;
  onColor: (color: T) => void;
  note: { exists: boolean; onOpen: () => void };
  onCopy: () => void;
  /** Reads aloud from there on. */
  onSpeak?: (() => void) | undefined;
  onDefine?: (() => void) | undefined;
  onTranslate?: (() => void) | undefined;
  onRemove?: (() => void) | undefined;
  labels: {
    addNote: string;
    seeNote: string;
    copy: string;
    speak?: string;
    define?: string;
    translate?: string;
    remove: string;
  };
}) {
  const { ref, ...roving } = useRoving<HTMLDivElement>();
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const { top, bottom, left, right } = box;

  useLayoutEffect(() => {
    if (!ref.current) return;
    const { offsetWidth: width, offsetHeight: height } = ref.current;
    const above = top - GAP - height;
    const middle = (left + right) / 2 - width / 2;
    const wanted = above > TOP_BAR ? above : bottom + GAP;
    // A passage longer than the screen has neither end in view.
    const lowest = document.documentElement.clientHeight - height - TOP_BAR;
    setPlace({
      top: Math.max(TOP_BAR + GAP, Math.min(wanted, lowest)) + window.scrollY,
      left: Math.max(8, Math.min(middle, document.documentElement.clientWidth - width - 8)),
    });
  }, [ref, top, bottom, left, right]);

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label={label}
      className={styles.bar}
      style={{ "--top": `${place?.top ?? 0}px`, "--left": `${place?.left ?? 0}px` } as CSSProperties}
      data-placed={place !== null}
      // Pressing a button must not take the selection away.
      onMouseDown={(event) => event.preventDefault()}
      {...roving}
    >
      {colors.map((option) => (
        <button
          key={option.value}
          type="button"
          className={styles.color}
          aria-label={option.label}
          aria-pressed={color === undefined ? undefined : option.value === color}
          aria-keyshortcuts={option.shortcut}
          title={`${option.label} (${option.shortcut})`}
          onClick={() => onColor(option.value)}
        >
          <span data-color={option.value} />
        </button>
      ))}
      <IconButton label={note.exists ? labels.seeNote : labels.addNote} shortcut="n" onClick={note.onOpen}>
        {note.exists ? (
          <MessageSquareText size="1.25rem" aria-hidden />
        ) : (
          <MessageSquarePlus size="1.25rem" aria-hidden />
        )}
      </IconButton>
      <IconButton label={labels.copy} shortcut="c" onClick={onCopy}>
        <Copy size="1.25rem" aria-hidden />
      </IconButton>
      {onSpeak && labels.speak && (
        <IconButton label={labels.speak} onClick={onSpeak}>
          <Headphones size="1.25rem" aria-hidden />
        </IconButton>
      )}
      {onDefine && labels.define && (
        <IconButton label={labels.define} onClick={onDefine}>
          <BookA size="1.25rem" aria-hidden />
        </IconButton>
      )}
      {onTranslate && labels.translate && (
        <IconButton label={labels.translate} onClick={onTranslate}>
          <Languages size="1.25rem" aria-hidden />
        </IconButton>
      )}
      {onRemove && (
        <IconButton label={labels.remove} shortcut="delete" onClick={onRemove}>
          <Trash2 size="1.25rem" aria-hidden />
        </IconButton>
      )}
    </div>
  );
}
