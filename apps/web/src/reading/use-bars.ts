import { useCallback, useEffect, useRef, useState } from "react";

/** Small movements, such as the shake of a finger, change nothing. */
const HIDE_AFTER = 24;
const SHOW_AFTER = 48;

/** The bars leave when the reader moves forward and return when they go back a little. */
export function useBars() {
  const [visible, setVisible] = useState(true);
  const origin = useRef(0);
  const ignoreUntil = useRef(0);

  useEffect(() => {
    origin.current = window.scrollY;
    const handle = () => {
      const y = window.scrollY;
      const moved = y - origin.current;
      const atEnd = y + document.documentElement.clientHeight >= document.documentElement.scrollHeight - 8;
      if (performance.now() < ignoreUntil.current) origin.current = y;
      else if (y <= 8 || atEnd || moved < -SHOW_AFTER) {
        setVisible(true);
        origin.current = y;
      } else if (moved > HIDE_AFTER) {
        setVisible(false);
        origin.current = y;
      }
    };
    window.addEventListener("scroll", handle, { passive: true });
    return () => window.removeEventListener("scroll", handle);
  }, []);

  return {
    visible,
    toggle: useCallback(() => setVisible((value) => !value), []),
    show: useCallback(() => setVisible(true), []),
    /** For movements the reader did not make with the page itself. */
    ignoreNextScroll: useCallback(() => {
      ignoreUntil.current = performance.now() + 250;
    }, []),
  };
}
