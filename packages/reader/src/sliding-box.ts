import type { PagedPlace, PagesInView, Point } from "./place.ts";
import { wantsLessMotion } from "./reader-context.ts";

const SLIDE_MS = 180;

/**
 * A box that shows one screen of what it holds. It never scrolls with a wheel or a finger: this class moves
 * it, always to the edge of a screen. The one after the last is the end of the chapter.
 */
export abstract class SlidingBox implements PagedPlace {
  protected readonly root: HTMLElement;
  protected readonly box: HTMLElement;
  private readonly onMove: (point: Point) => void;
  protected point: Point | null = null;
  /** From 0. */
  protected screen = 0;
  protected screens = 1;
  private ownScroll = 0;
  private slide = 0;

  /** `box` holds the chapter and what comes after it, and has `--screens` to know where to put it. */
  constructor(root: HTMLElement, box: HTMLElement, onMove: (point: Point) => void) {
    this.root = root;
    this.box = box;
    this.onMove = onMove;
    box.addEventListener("scroll", this.handleScroll, { passive: true });
    box.addEventListener("focusin", this.handleFocus);
  }

  /** Measures again how many screens there are. */
  protected abstract count(): void;
  protected abstract screenOf(point: Point): number;
  protected abstract screenOfElement(element: Element): number;
  /** The first thing on screen. */
  protected abstract read(): Point | null;
  /** Makes ready what is about to be seen. */
  protected abstract prepare(): void;
  abstract pages(): PagesInView;

  destroy() {
    cancelAnimationFrame(this.slide);
    this.box.removeEventListener("scroll", this.handleScroll);
    this.box.removeEventListener("focusin", this.handleFocus);
    this.box.style.removeProperty("--screens");
  }

  current() {
    return this.point;
  }

  goTo(point: Point | null) {
    this.point = point;
    this.measure();
    this.show(point ? this.screenOf(point) : 0);
  }

  progress() {
    return this.screens === 1 ? 1 : Math.min(1, this.screen / (this.screens - 1));
  }

  seek(progress: number) {
    this.show(Math.round(progress * (this.screens - 1)));
    this.follow();
  }

  isInView(point: Point) {
    return this.screenOf(point) === this.screen;
  }

  turn(by: 1 | -1, { animate = false } = {}) {
    const next = this.screen + by;
    if (next < 0 || next > this.screens) {
      this.settle();
      return false;
    }
    this.show(next, animate);
    this.follow();
    return true;
  }

  drag(distance: number) {
    cancelAnimationFrame(this.slide);
    this.scrollTo(this.leftOf(this.screen) - distance);
  }

  settle() {
    this.show(this.screen, true);
  }

  /** The size of the page, the letters or the content changed: the same line goes back on screen. */
  protected arrange = () => {
    const wasAtEnd = this.screen >= this.screens && this.screen > 0;
    this.measure();
    if (wasAtEnd) this.show(this.screens);
    else this.show(this.point ? this.screenOf(this.point) : Math.min(this.screen, this.screens - 1));
  };

  private measure() {
    this.count();
    this.box.style.setProperty("--screens", `${this.screens}`);
  }

  /** Something else moved the box: the focus, the search of the browser or a selection. */
  private handleScroll = () => {
    if (Math.abs(this.box.scrollLeft - this.ownScroll) < 2 && this.box.scrollTop === 0) return;
    const focused = this.root.ownerDocument.activeElement;
    const byFocus = focused && !focused.contains(this.root) && this.box.contains(focused);
    this.moveTo(
      byFocus ? this.screenWith(focused) : Math.round(Math.abs(this.box.scrollLeft) / this.width()),
    );
  };

  /** Not every browser moves the box when the focus goes to another screen. */
  private handleFocus = ({ target }: FocusEvent) => {
    if (!(target instanceof Element) || target.contains(this.root)) return;
    const { left, right } = this.box.getBoundingClientRect();
    const isSeen = [...target.getClientRects()].some((part) => part.right > left && part.left < right);
    if (!isSeen) this.moveTo(this.screenWith(target));
  };

  private screenWith = (element: Element) =>
    this.root.contains(element) ? this.screenOfElement(element) : this.screens;

  private moveTo(screen: number) {
    this.show(Math.min(this.screens, Math.max(0, screen)));
    this.follow();
  }

  private follow() {
    if (this.screen < this.screens) this.point = this.read() ?? this.point;
    if (this.point) this.onMove(this.point);
  }

  private show(screen: number, animate = false) {
    this.screen = screen;
    const target = this.leftOf(screen);
    cancelAnimationFrame(this.slide);
    this.prepare();
    if (!animate || wantsLessMotion()) {
      this.scrollTo(target);
      return;
    }
    const from = this.box.scrollLeft;
    const start = performance.now();
    const step = (now: number) => {
      const share = Math.min(1, Math.max(0, (now - start) / SLIDE_MS));
      this.scrollTo(from + (target - from) * (1 - (1 - share) ** 3));
      if (share < 1) this.slide = requestAnimationFrame(step);
    };
    this.slide = requestAnimationFrame(step);
  }

  private scrollTo(left: number) {
    this.box.scrollTo({ left, top: 0, behavior: "instant" });
    this.ownScroll = this.box.scrollLeft;
  }

  protected width = () => this.box.clientWidth || 1;
  /** What is read from right to left scrolls below zero. */
  private leftOf = (screen: number) => screen * this.width() * (this.box.dir === "rtl" ? -1 : 1);
}
