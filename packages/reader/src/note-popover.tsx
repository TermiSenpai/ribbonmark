import { IconButton } from "@app/ui";
import { X } from "lucide-react";
import { type ReactNode, type Ref, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import styles from "./note-popover.module.css";
import { useReader } from "./reader-context.ts";

export type NoteHandle = { open: (id: string, from: HTMLElement) => void };
const ANCHOR = "anchor-name";

/** A footnote next to its number. It lives outside the chapter, whose blocks must not be repeated. */
export function NotePopover({
  ref,
  language,
  children,
}: {
  ref: Ref<NoteHandle>;
  language: string;
  children: (id: string) => ReactNode;
}) {
  const { labels } = useReader();
  const popover = useRef<HTMLDivElement>(null);
  const [note, setNote] = useState<{ id: string; from: HTMLElement } | null>(null);
  const closed = useRef<{ from: HTMLElement; at: number } | null>(null);

  useImperativeHandle(ref, () => ({
    open: (id, from) => {
      // The same tap that reaches the number has just closed it.
      const last = closed.current;
      if (last?.from === from && performance.now() - last.at < 300) return;
      setNote({ id, from });
    },
  }));
  useLayoutEffect(() => {
    if (!note) return;
    const { from } = note;
    from.style.setProperty(ANCHOR, "--reader-note");
    popover.current?.showPopover();
    popover.current?.focus({ preventScroll: true });
    return () => {
      from.style.removeProperty(ANCHOR);
    };
  }, [note]);

  return (
    <div
      ref={popover}
      popover="auto"
      role="note"
      tabIndex={-1}
      lang={language}
      className={styles.note}
      aria-label={note?.from.getAttribute("aria-label") ?? undefined}
      onToggle={(event) => {
        if (event.newState !== "closed" || !note) return;
        closed.current = { from: note.from, at: performance.now() };
        setNote(null);
      }}
    >
      {note && (
        <>
          <div className={styles.text}>{children(note.id)}</div>
          <IconButton label={labels.close} onClick={() => popover.current?.hidePopover()}>
            <X size="1.125rem" aria-hidden />
          </IconButton>
        </>
      )}
    </div>
  );
}
