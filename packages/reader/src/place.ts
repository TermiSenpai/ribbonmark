/** A place in a chapter: a character of a text block, or a height inside any other block. */
export type Point = { blockId: string; charOffset: number; blockFraction?: number };

/** Pages on screen, counted from 1. After the last one comes the end of the chapter. */
export type PagesInView = { from: number; to: number; total: number; isEnd: boolean };

/** Knows what is being read and keeps it in view, however the chapter is laid out. */
export interface Place {
  /** Moves to a point and stays there until the reader moves. */
  goTo(point: Point | null): void;
  current(): Point | null;
  /** 0 at the start and 1 when the last line is on screen. */
  progress(): number;
  seek(progress: number): void;
  /** Whether a point is on screen, not covered by the bars. */
  /** `lowest` is the part of a page that scrolls, from its top, that counts as being in view. */
  isInView(point: Point, lowest?: number): boolean;
  destroy(): void;
}

export interface PagedPlace extends Place {
  pages(): PagesInView;
  /** Goes forwards or backwards. False when there is nowhere to go. */
  turn(by: 1 | -1, options?: { animate?: boolean }): boolean;
  /** Follows a finger. `turn` or `settle` have to come after it. */
  drag(distance: number): void;
  settle(): void;
}

export const isPaged = (place: Place): place is PagedPlace => "turn" in place;

/** Blocks that are laid out: what is inside something closed has no place. */
export const laidOutBlocks = (root: Element) => [
  ...root.querySelectorAll<HTMLElement>("[data-block-id]:not(details:not([open]) *)"),
];

/** What stands for a block: itself, or whatever keeps it closed. */
export function standIn(root: Element, blockId: string): Element | null {
  const element = root.querySelector(`[data-block-id="${CSS.escape(blockId)}"]`);
  return element?.closest("details:not([open])") ?? element;
}

/** First index that meets a condition that, once met, holds until the end. The last one if none does. */
export function firstIndex(length: number, meets: (index: number) => boolean): number {
  let low = 0;
  let high = Math.max(0, length - 1);
  while (low < high) {
    const middle = (low + high) >> 1;
    if (meets(middle)) high = middle;
    else low = middle + 1;
  }
  return low;
}
