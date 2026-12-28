import { type PagesInView, type Point, standIn } from "./place.ts";
import { leaveWhole, noteWidth, zoomScreen } from "./screen-zoom.ts";
import { SlidingBox } from "./sliding-box.ts";

/** Screens at each side whose pictures are loaded before they are asked for. */
const NEAR = 2;

/** Pages of pictures, already put in screens of one or two. */
export class ScreenTracker extends SlidingBox {
  private readonly observer: ResizeObserver;
  private all: HTMLElement[] = [];

  constructor(root: HTMLElement, box: HTMLElement, onMove: (point: Point) => void) {
    super(root, box, onMove);
    this.observer = new ResizeObserver(this.arrange);
    this.observer.observe(box);
    this.arrange();
  }

  override destroy() {
    super.destroy();
    this.observer.disconnect();
  }

  pages(): PagesInView {
    const isEnd = this.screen >= this.screens;
    const seen = pagesIn(this.all[Math.min(this.screen, this.screens - 1)]);
    const from = (seen[0] ?? 0) + 1;
    return { from, to: (seen.at(-1) ?? 0) + 1, total: pagesIn(this.root).length, isEnd };
  }

  /** Enlarges what is on screen, around its centre. Zero leaves it whole. */
  zoom(factor: number) {
    const screen = this.all[this.screen];
    if (!screen) return;
    if (factor === 0) leaveWhole(screen);
    else zoomScreen(screen, factor);
  }

  /** Moves a page that is taller than the screen. False when it has nothing more in that direction. */
  scroll(share: number): boolean {
    const screen = this.all[this.screen];
    if (!screen) return false;
    const room = share > 0 ? screen.scrollHeight - screen.clientHeight - screen.scrollTop : screen.scrollTop;
    if (room < 2) return false;
    screen.scrollBy({ top: share * screen.clientHeight, behavior: "instant" });
    return true;
  }

  protected count() {
    this.all = [...this.root.querySelectorAll<HTMLElement>("[data-screen]")];
    this.screens = Math.max(1, this.all.length);
  }

  protected prepare() {
    this.all.forEach((screen, index) => {
      if (index === this.screen) noteWidth(screen);
      else leaveWhole(screen);
    });
    for (const screen of this.all.slice(Math.max(0, this.screen - NEAR), this.screen + NEAR + 1)) {
      for (const picture of screen.querySelectorAll<HTMLImageElement>("img[loading=lazy]")) {
        picture.loading = "eager";
      }
    }
  }

  protected screenOfElement = (element: Element) => {
    const screen = element.closest<HTMLElement>("[data-screen]");
    return screen ? this.all.indexOf(screen) : this.screens;
  };

  protected screenOf({ blockId, blockFraction = 0 }: Point): number {
    const parts = [
      ...this.root.querySelectorAll<HTMLElement>(`[data-page][data-block-id="${CSS.escape(blockId)}"]`),
    ];
    const element =
      parts.findLast(({ dataset }) => Number(dataset.fraction) <= blockFraction) ??
      standIn(this.root, blockId);
    return element ? this.screenOfElement(element) : Math.min(this.screen, this.screens - 1);
  }

  protected read(): Point | null {
    const element = this.all[this.screen]?.querySelector<HTMLElement>("[data-block-id]");
    if (!element) return null;
    const { blockId, fraction } = element.dataset;
    return { blockId: blockId!, charOffset: 0, ...(Number(fraction) && { blockFraction: Number(fraction) }) };
  }
}

const pagesIn = (element: Element | undefined) =>
  [...(element?.querySelectorAll<HTMLElement>("[data-page]") ?? [])].map(({ dataset }) =>
    Number(dataset.page),
  );
