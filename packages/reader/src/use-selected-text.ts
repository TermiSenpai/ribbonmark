import { type RefObject, useCallback, useEffect, useState } from "react";
import { type SelectedText, selectedText } from "./dom-text.ts";

/** What the reader has selected in the chapter, once they have finished selecting it. */
export function useSelectedText(chapter: RefObject<HTMLElement | null>) {
  const [selected, setSelected] = useState<{ text: SelectedText; range: Range } | null>(null);

  useEffect(() => {
    let timer = 0;
    let isPressed = false;
    const read = () => {
      const selection = window.getSelection();
      const range = selection && !selection.isCollapsed ? selection.getRangeAt(0) : null;
      const text = range && chapter.current && selectedText(chapter.current, range);
      setSelected(text ? { text, range: range.cloneRange() } : null);
    };
    const change = () => {
      window.clearTimeout(timer);
      // With a finger or the keyboard there is no end, only a pause.
      if (!isPressed) timer = window.setTimeout(read, 180);
    };
    const press = (event: PointerEvent) => {
      isPressed = event.pointerType === "mouse";
    };
    const release = () => {
      if (!isPressed) return;
      isPressed = false;
      change();
    };
    document.addEventListener("selectionchange", change);
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("pointerup", release, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("selectionchange", change);
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("pointerup", release, true);
    };
  }, [chapter]);

  const clear = useCallback(() => {
    window.getSelection()?.removeAllRanges();
    setSelected(null);
  }, []);
  return { selected, clear };
}
