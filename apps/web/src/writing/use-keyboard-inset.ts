import { useEffect } from "react";

/**
 * Leaves in `--keyboard` what the keyboard of a phone covers. Most browsers make the page smaller by
 * themselves; Safari puts the keyboard over it.
 */
export function useKeyboardInset() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const { style } = document.documentElement;
    const measure = () => {
      const covered = window.innerHeight - viewport.height - viewport.offsetTop;
      // With the page zoomed in, what is missing is not a keyboard.
      const isKeyboard = viewport.scale < 1.05 && covered > 80;
      style.setProperty("--keyboard", `${isKeyboard ? Math.round(covered) : 0}px`);
    };
    measure();
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
      style.removeProperty("--keyboard");
    };
  }, []);
}
