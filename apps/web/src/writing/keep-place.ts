import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

type Place = { id: string; top: number };

/** What the bars on top of the page cover. */
const COVERED = 128;
const SETTLE_MS = 120;
const blocks = "[data-id], [data-block-id]";

/** The first block that can be seen, and how high it is. Nothing at the beginning of the page. */
export function placeIn(root: ParentNode, scrolled: number): Place | null {
  if (scrolled < COVERED) return null;
  for (const element of root.querySelectorAll<HTMLElement>(blocks)) {
    const { top, bottom, height } = element.getBoundingClientRect();
    if (height > 0 && bottom > COVERED) return { id: idOf(element), top };
  }
  return null;
}

/** How far the page has to move for that block to be at the same height. Nothing if it is not there. */
export function distanceTo(root: ParentNode, { id, top }: Place): number | null {
  for (const element of root.querySelectorAll<HTMLElement>(blocks)) {
    if (idOf(element) !== id) continue;
    const box = element.getBoundingClientRect();
    if (box.height > 0) return box.top - top;
  }
  return null;
}

const idOf = ({ dataset }: HTMLElement) => dataset.id ?? dataset.blockId ?? "";

/**
 * The editor and the preview draw the same blocks: going from one to the other stays at the same
 * paragraph. While `view` is null something else is on the screen, and the place waits.
 */
export function useSamePlace(root: RefObject<HTMLElement | null>, view: string | null) {
  const place = useRef<Place | null>(null);
  useLayoutEffect(() => {
    if (view === null) {
      window.scrollTo(0, 0);
      return;
    }
    const distance = root.current && place.current && distanceTo(root.current, place.current);
    if (distance === null) window.scrollTo(0, 0);
    else window.scrollBy(0, distance);
  }, [root, view]);
  useEffect(() => {
    if (view === null) return;
    let timer = 0;
    const look = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        place.current = root.current && placeIn(root.current, window.scrollY);
      }, SETTLE_MS);
    };
    look();
    window.addEventListener("scroll", look, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", look);
    };
  }, [root, view]);
}
