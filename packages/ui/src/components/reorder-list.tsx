import { GripVertical } from "lucide-react";
import { type PointerEvent, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import styles from "./reorder-list.module.css";

export type ReorderItem = { id: string; name: string; content: ReactNode };

/** Pixels from the edges of the window where dragging makes the page move. */
const EDGE = 72;
const MAX_SPEED = 14;

/**
 * A list whose order is chosen by hand: dragging the handle of a row, or with the arrows on it. While
 * dragging nothing moves but the row: a line says where it will fall.
 */
export function ReorderList({
  items,
  labels,
  onMove,
}: {
  items: ReorderItem[];
  labels: {
    /** Name of a handle, with how to use it from the keyboard. */
    handle: (name: string) => string;
    moved: (name: string, place: number, total: number) => string;
  };
  onMove: (id: string, to: number) => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  const drag = useRef<{ id: string; pointer: number; startY: number; lastY: number; frame: number } | null>(
    null,
  );
  const [dragged, setDragged] = useState<string | null>(null);
  const [drop, setDrop] = useState<number | null>(null);
  const dropAt = useRef<number | null>(null);
  const [status, setStatus] = useState("");
  const focusAfter = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (focusAfter.current === null) return;
    const id = focusAfter.current;
    focusAfter.current = null;
    const row = rowOf(id);
    row?.scrollIntoView({ block: "nearest" });
    row?.querySelector<HTMLElement>("[data-handle]")?.focus({ preventScroll: true });
  });

  const rows = () => [...(list.current?.children ?? [])] as HTMLElement[];
  const rowOf = (id: string) => rows().find((row) => row.dataset.id === id);
  const indexOf = (id: string) => items.findIndex((item) => item.id === id);

  const move = (id: string, to: number) => {
    const from = indexOf(id);
    const place = Math.max(0, Math.min(items.length - 1, to));
    if (from === -1 || place === from) return;
    focusAfter.current = id;
    onMove(id, place);
    setStatus(labels.moved(items[from]!.name, place + 1, items.length));
  };

  /** The row follows the pointer, and the line goes before the first row whose middle is under it. */
  const follow = () => {
    const current = drag.current;
    if (!current) return;
    const row = rowOf(current.id);
    if (row) row.style.translate = `0 ${current.lastY - current.startY + window.scrollY}px`;
    const others = rows().filter((other) => other !== row);
    const before = others.findIndex((other) => {
      const box = other.getBoundingClientRect();
      return current.lastY < box.top + box.height / 2;
    });
    const to = before === -1 ? others.length : before;
    dropAt.current = to;
    setDrop(to === indexOf(current.id) ? null : to);
  };
  const scroll = () => {
    const current = drag.current;
    if (!current) return;
    const over = Math.min(0, current.lastY - EDGE) + Math.max(0, current.lastY - (window.innerHeight - EDGE));
    if (over !== 0) {
      window.scrollBy(0, Math.max(-MAX_SPEED, Math.min(MAX_SPEED, over / 4)));
      follow();
    }
    current.frame = requestAnimationFrame(scroll);
  };
  const end = (commit: boolean) => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    cancelAnimationFrame(current.frame);
    const row = rowOf(current.id);
    if (row) row.style.translate = "";
    setDragged(null);
    setDrop(null);
    if (commit && dropAt.current !== null) move(current.id, dropAt.current);
    dropAt.current = null;
  };
  const start = (event: PointerEvent<HTMLButtonElement>, id: string) => {
    if (event.button !== 0 || drag.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id,
      pointer: event.pointerId,
      startY: event.clientY + window.scrollY,
      lastY: event.clientY,
      frame: requestAnimationFrame(scroll),
    };
    setDragged(id);
  };
  // The line goes after the rows that stay above, not counting the one that is being dragged.
  const line = drop === null ? null : items.filter((item) => item.id !== dragged)[drop]?.id;

  return (
    <>
      <ul ref={list} className={styles.list} data-dragging={dragged !== null || undefined}>
        {items.map((item, index) => (
          <li
            key={item.id}
            data-id={item.id}
            className={styles.row}
            data-dragged={item.id === dragged || undefined}
            data-line={
              drop === null
                ? undefined
                : item.id === line
                  ? "before"
                  : line === undefined && index === items.length - (items.at(-1)?.id === dragged ? 2 : 1)
                    ? "after"
                    : undefined
            }
          >
            <div className={styles.content}>{item.content}</div>
            <button
              type="button"
              data-handle
              className={styles.handle}
              aria-label={labels.handle(item.name)}
              title={labels.handle(item.name)}
              onPointerDown={(event) => start(event, item.id)}
              onPointerMove={(event) => {
                if (drag.current?.pointer !== event.pointerId) return;
                drag.current.lastY = event.clientY;
                follow();
              }}
              onPointerUp={(event) => drag.current?.pointer === event.pointerId && end(true)}
              onPointerCancel={(event) => drag.current?.pointer === event.pointerId && end(false)}
              onLostPointerCapture={() => end(false)}
              onKeyDown={(event) => {
                const steps: Record<string, number> = { ArrowUp: index - 1, ArrowDown: index + 1 };
                if (event.key === "Escape") end(false);
                const to = steps[event.key];
                if (to === undefined || drag.current) return;
                event.preventDefault();
                move(item.id, to);
              }}
            >
              <GripVertical size={20} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <p className={styles.status} role="status">
        {status}
      </p>
    </>
  );
}
