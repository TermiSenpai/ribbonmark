import { type RefObject, useLayoutEffect, useState } from "react";

/** How many columns a grid has now, or null while it is not one: on a phone some of them are a row that slides. */
export function useColumns(ref: RefObject<HTMLElement | null>): number | null {
  const [columns, setColumns] = useState<number | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const { display, gridTemplateColumns } = getComputedStyle(element);
      setColumns(display === "grid" ? gridTemplateColumns.split(" ").length : null);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return columns;
}
