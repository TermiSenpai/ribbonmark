import { BlockText } from "./dom-text.ts";
import { firstIndex, laidOutBlocks, type Place, type Point, standIn } from "./place.ts";

/** The line being read is around here, not at the top edge. Share of the height of the screen. */
const READING_LINE = 0.2;
/** Pixels at each end of the screen where the bars can be. */
const BARS = 64;

/**
 * Knows which line is being read and keeps it in place when the text is laid out again.
 * Works on the scroll of the page.
 */
export class PositionTracker implements Place {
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
  private hold() {
    if (this.point) this.scrollTo(this.scrollFor(this.point) - this.lead);
    this.width = this.root.clientWidth;
  }

  /** Whether a point is on screen, not covered by the bars. */
  isInView(point: Point, lowest = 1): boolean {
    const top = this.scrollFor(point) - window.scrollY + this.line();
    return top >= BARS && top < Math.min(this.screenHeight() - BARS, this.screenHeight() * lowest);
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

  private scrollFor(point: Point): number {
    const element = standIn(this.root, point.blockId);
    if (!element) return window.scrollY;
    const isFirst = element === this.root.querySelector("[data-block-id]");
    if (isFirst && point.charOffset === 0 && !point.blockFraction) return 0;
    const box = element.getBoundingClientRect();
    const isText = element instanceof HTMLElement && element.dataset.text !== undefined;
    const isClosed = element.matches("details:not([open])");
    const top = isText
      ? (new BlockText(element).boxOf(point.charOffset)?.top ?? box.top)
      : box.top + box.height * (isClosed ? 0 : (point.blockFraction ?? 0));
    return Math.max(0, top + window.scrollY - this.line());
  }

  private read(): Point | null {
    const line = this.line();
    const blocks = laidOutBlocks(this.root);
    const isBelow = (index: number) => blocks[index]!.getBoundingClientRect().bottom > line;
    const element = blocks[firstIndex(blocks.length, isBelow)];
    if (!element) return null;
    const blockId = element.dataset.blockId!;
    const box = element.getBoundingClientRect();
    if (element.dataset.text === undefined) {
      const fraction = box.height === 0 ? 0 : (line - box.top) / box.height;
      return { blockId, charOffset: 0, blockFraction: Math.min(1, Math.max(0, fraction)) };
    }
    return {
      blockId,
      charOffset: box.top >= line ? 0 : new BlockText(element).firstWhere(({ bottom }) => bottom > line),
    };
  }
}
