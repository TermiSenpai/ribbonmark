import { type KeyboardEvent, type RefObject, useCallback, useLayoutEffect, useRef } from "react";

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

/** The menus that open from the row have their own arrows. */
const CONTROLS = "button:not([popover] *, :disabled)";

/**
 * One stop for the Tab key in a row of controls; the arrows move inside it.
 * The browser's own `focusgroup` does this, but only in some of them.
 */
export function useRoving<T extends HTMLElement>(): {
  ref: RefObject<T | null>;
  onKeyDown: (event: KeyboardEvent) => void;
  onFocus: (event: { target: EventTarget }) => void;
} {
  const ref = useRef<T>(null);
  const items = useCallback(() => [...(ref.current?.querySelectorAll<HTMLElement>(CONTROLS) ?? [])], []);
  const stopAt = useCallback(
    (stop: HTMLElement | undefined) => {
      for (const item of items()) item.tabIndex = item === stop ? 0 : -1;
    },
    [items],
  );
  useLayoutEffect(() => {
    const list = items();
    const active = document.activeElement;
    stopAt(
      list.find((item) => item === active) ??
        list.find((item) => item.getAttribute("aria-selected") === "true") ??
        list[0],
    );
  });
  return {
    ref,
    onFocus: ({ target }) => {
      const item = items().find((candidate) => candidate === target);
      if (item) stopAt(item);
    },
    onKeyDown: (event) => {
      const list = items();
      const current = list.indexOf(document.activeElement as HTMLElement);
      const isRtl = ref.current && getComputedStyle(ref.current).direction === "rtl";
      const step = (STEPS[event.key] ?? 0) * (isRtl ? -1 : 1);
      const next =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? list.length - 1
            : step === 0
              ? -1
              : (current + step + list.length) % list.length;
      if (current === -1 || next === -1) return;
      event.preventDefault();
      list[next]?.focus();
    },
  };
}
