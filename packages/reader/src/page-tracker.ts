import { BlockText } from "./dom-text.ts";
import { firstIndex, laidOutBlocks, type PagesInView, type Point, standIn } from "./place.ts";
import { SlidingBox } from "./sliding-box.ts";

/** A text laid out in columns, inside a box that shows one or two of them. */
export class PageTracker extends SlidingBox {
  private readonly columns: 1 | 2;
  private readonly observer: ResizeObserver;
  /** A media that fails is replaced by a message of another size, and a highlight can add a sign. */
  private readonly changes: MutationObserver;
  private total = 1;

  constructor(root: HTMLElement, box: HTMLElement, columns: 1 | 2, onMove: (point: Point) => void) {
    super(root, box, onMove);
    this.columns = columns;
    this.observer = new ResizeObserver(this.arrange);
    this.observer.observe(box);
    this.changes = new MutationObserver(this.arrange);
    this.changes.observe(root, { childList: true, subtree: true });
    // Neither of the two bubbles: a picture without known measures, and something that opens.
    root.addEventListener("load", this.arrange, true);
    root.addEventListener("toggle", this.arrange, true);
    document.fonts?.addEventListener("loadingdone", this.arrange);
    this.arrange();
  }

  override destroy() {
    super.destroy();
    this.observer.disconnect();
    this.changes.disconnect();
    this.root.removeEventListener("load", this.arrange, true);
    this.root.removeEventListener("toggle", this.arrange, true);
    document.fonts?.removeEventListener("loadingdone", this.arrange);
  }

  pages(): PagesInView {
    const isEnd = this.screen >= this.screens;
    const from = Math.min(this.screen, this.screens - 1) * this.columns + 1;
    return { from, to: Math.min(this.total, from + this.columns - 1), total: this.total, isEnd };
  }

  protected count() {
    const last = this.root.lastElementChild;
    this.total = last ? Math.max(1, this.lastColumn(last) + 1) : 1;
    this.screens = Math.ceil(this.total / this.columns);
  }

  /** Pictures are loaded when they are about to be seen, and the box hides from the browser which ones are. */
  protected prepare() {
    for (const picture of this.root.querySelectorAll<HTMLImageElement>("img[loading=lazy]")) {
      if (Math.abs(this.screenOfElement(picture) - this.screen) <= 1) picture.loading = "eager";
    }
  }

  protected screenOfElement = (element: Element) =>
    Math.floor(this.column(element.getBoundingClientRect()) / this.columns);

  private column(rect: { left: number }) {
    const left = rect.left - this.box.getBoundingClientRect().left + this.box.scrollLeft;
    return Math.floor((left + 1) / (this.width() / this.columns));
  }

  /** A block that goes on in the next page has a rectangle in each one. */
  private lastColumn = (element: Element) =>
    Math.max(-1, ...[...element.getClientRects()].map((rect) => this.column(rect)));

  protected screenOf(point: Point): number {
    const element = standIn(this.root, point.blockId);
    if (!element) return Math.min(this.screen, this.screens - 1);
    const isText = element instanceof HTMLElement && element.dataset.text !== undefined;
    const rect = (isText && new BlockText(element).boxOf(point.charOffset)) || element.getClientRects()[0];
    const screen = rect ? Math.floor(this.column(rect) / this.columns) : 0;
    return Math.min(this.screens - 1, Math.max(0, screen));
  }

  protected read(): Point | null {
    const first = this.screen * this.columns;
    const blocks = laidOutBlocks(this.root);
    const element = blocks[firstIndex(blocks.length, (index) => this.lastColumn(blocks[index]!) >= first)];
    if (!element) return null;
    const charOffset =
      element.dataset.text === undefined
        ? 0
        : new BlockText(element).firstWhere((box) => this.column(box) >= first);
    return { blockId: element.dataset.blockId!, charOffset };
  }
}
