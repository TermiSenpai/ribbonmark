import { BlockText } from "./dom-text.ts";

/** A place in a chapter: a character of a text block, or a height inside any other block. */
export type Point = { blockId: string; charOffset: number; blockFraction?: number };

/** The line being read is around here, not at the top edge. Share of the height of the screen. */
const READING_LINE = 0.2;
/** Pixels at each end of the screen where the bars can be. */
const BARS = 64;

/**
 * Knows which line is being read and keeps it in place when the text is laid out again.
 * Works on the scroll of the page.
 */
export class PositionTracker {
  private readonly root: HTMLElement;
  private readonly onMove: (point: Point) => void;
  private readonly observer: ResizeObserver;
  private point: Point | null = null;
  /** Pixels between the line being read and where the reader left it. Putting it back must not move it. */
  private lead = 0;
  private ownScroll: number | null = null;
  private frame = 0;
  private width = 0;

  constructor(root: HTMLElement, onMove: (point: Point) => void) {
    this.root = root;
    this.onMove = onMove;
    this.observer = new ResizeObserver(() => this.hold());
    this.observer.observe(root);
    this.width = root.clientWidth;
    window.addEventListener("scroll", this.handleScroll, { passive: true });
  }

  destroy() {
    this.observer.disconnect();
    cancelAnimationFrame(this.frame);
    window.removeEventListener("scroll", this.handleScroll);
  }

  /** Moves to a point and stays there until the reader scrolls. */
  goTo(point: Point | null) {
    if (point !== this.point) this.lead = 0;
    this.point = point;
    this.scrollTo(point ? this.scrollFor(point) - this.lead : 0);
  }

  /** 0 at the start and 1 when the last line is on screen. */
  progress(): number {
    return Math.min(1, Math.max(0, window.scrollY / this.scrollRange()));
  }

  seek(progress: number) {
    this.scrollTo(progress * this.scrollRange());
    this.follow();
  }

  /** Puts the line being read back in its place. */
  hold() {
    if (this.point) this.scrollTo(this.scrollFor(this.point) - this.lead);
    this.width = this.root.clientWidth;
  }

  /** Whether a point is on screen, not covered by the bars. */
  isInView(point: Point): boolean {
    const top = this.scrollFor(point) - window.scrollY + this.line();
    return top >= BARS && top < this.screenHeight() - BARS;
  }

  current() {
    return this.point;
  }

  private handleScroll = () => {
    if (this.ownScroll !== null && Math.abs(window.scrollY - this.ownScroll) < 2) return;
    this.ownScroll = null;
    // Turning the device can scroll the page before the new layout is announced.
    if (this.root.clientWidth !== this.width) return;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.follow());
  };

  private follow() {
    this.point = this.read();
    if (!this.point) return;
    this.lead = this.scrollFor(this.point) - window.scrollY;
    this.onMove(this.point);
  }

  private scrollTo(top: number) {
    window.scrollTo({ top, behavior: "instant" });
    this.ownScroll = window.scrollY;
  }

  private scrollRange() {
    const bottom = this.root.getBoundingClientRect().bottom + window.scrollY;
    return Math.max(1, bottom - this.screenHeight());
  }

  /** Does not change when a phone hides its address bar. */
  private screenHeight = () => document.documentElement.clientHeight;
  private line = () => this.screenHeight() * READING_LINE;
  /** Blocks that are laid out: what is inside something closed has no place. */
  private blocks = () => [
    ...this.root.querySelectorAll<HTMLElement>("[data-block-id]:not(details:not([open]) *)"),
  ];

  private scrollFor(point: Point): number {
    const blocks = this.blocks();
    const element = blocks.find((candidate) => candidate.dataset.blockId === point.blockId);
    if (!element) {
      const closed = this.root
        .querySelector(`[data-block-id="${CSS.escape(point.blockId)}"]`)
        ?.closest("details:not([open])");
      return closed ? closed.getBoundingClientRect().top + window.scrollY - this.line() : window.scrollY;
    }
    const box = element.getBoundingClientRect();
    if (element === blocks[0] && point.charOffset === 0 && !point.blockFraction) return 0;
    const top =
      element.dataset.text === undefined
        ? box.top + box.height * (point.blockFraction ?? 0)
        : (new BlockText(element).topOf(point.charOffset) ?? box.top);
    return Math.max(0, top + window.scrollY - this.line());
  }

  private read(): Point | null {
    const line = this.line();
    const blocks = this.blocks();
    let low = 0;
    let high = blocks.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (blocks[middle]!.getBoundingClientRect().bottom > line) high = middle;
      else low = middle + 1;
    }
    const element = blocks[low];
    if (!element) return null;
    const blockId = element.dataset.blockId!;
    const box = element.getBoundingClientRect();
    if (element.dataset.text === undefined) {
      const fraction = box.height === 0 ? 0 : (line - box.top) / box.height;
      return { blockId, charOffset: 0, blockFraction: Math.min(1, Math.max(0, fraction)) };
    }
    return { blockId, charOffset: box.top >= line ? 0 : new BlockText(element).offsetAt(line) };
  }
}
