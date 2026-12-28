import type { ReadingDirection } from "@app/content";
import type { PagedPlace } from "@app/reader";
import { type PointerEvent, useRef } from "react";

/** Pixels before a finger is moving and not touching. */
const START = 10;
/** Pixels, or pixels each millisecond, that turn the page. */
const FAR = 70;
const FAST = 0.4;

/** What a finger that moved sideways asks for. */
export function swipeOf(
  distance: number,
  milliseconds: number,
  direction: ReadingDirection = "ltr",
): 1 | -1 | 0 {
  const isEnough = Math.abs(distance) > FAR || Math.abs(distance) / Math.max(1, milliseconds) > FAST;
  if (!isEnough || Math.abs(distance) <= START) return 0;
  return distance < 0 === (direction === "ltr") ? 1 : -1;
}

/** Turns pages by sliding a finger over them. The page follows it. */
export function useSwipe(
  paged: () => PagedPlace | null,
  direction: ReadingDirection,
  onTurn: (by: 1 | -1) => void,
) {
  const touch = useRef<{ id: number; x: number; y: number; at: number; moving: boolean } | null>(null);
  /** The browser makes a click out of a finger that is lifted: that one is not a tap. */
  const wasSwipe = useRef(false);

  const end = (event: PointerEvent) => {
    const started = touch.current;
    if (started?.id !== event.pointerId) return;
    touch.current = null;
    if (!started.moving) return;
    const by =
      event.type === "pointerup"
        ? swipeOf(event.clientX - started.x, event.timeStamp - started.at, direction)
        : 0;
    if (by === 0) paged()?.settle();
    else onTurn(by);
  };

  return {
    wasSwipe,
    handlers: {
      onPointerDown: (event: PointerEvent) => {
        wasSwipe.current = false;
        const isOwn =
          event.target instanceof Element && event.target.closest("input, [data-player], [data-pans]");
        if (event.pointerType !== "touch" || isOwn || !paged()) return;
        if (touch.current) {
          // A second finger is there to enlarge.
          paged()?.settle();
          touch.current = null;
          return;
        }
        const { pointerId: id, clientX: x, clientY: y, timeStamp: at } = event;
        touch.current = { id, x, y, at, moving: false };
      },
      onPointerMove: (event: PointerEvent) => {
        const started = touch.current;
        if (started?.id !== event.pointerId) return;
        const x = event.clientX - started.x;
        const y = event.clientY - started.y;
        if (!started.moving) {
          if (Math.hypot(x, y) < START) return;
          // Up and down it is not for us, and with something selected the finger is choosing text.
          if (Math.abs(y) > Math.abs(x) || window.getSelection()?.toString()) {
            touch.current = null;
            return;
          }
          started.moving = true;
          wasSwipe.current = true;
        }
        paged()?.drag(x);
      },
      onPointerUp: end,
      onPointerCancel: end,
    },
  };
}
