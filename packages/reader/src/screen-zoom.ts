const MAX = 6;
/** What a double click enlarges. */
const DOUBLE = 2.5;
/** Pixels before a mouse is moving the page and not clicking. */
const START = 4;
/** Part of the screen at each side that is for turning pages: there, two clicks are two pages. */
const SIDE = 0.3;

type Spot = { x: number; y: number };

const zoomOf = (screen: HTMLElement) => Number(screen.style.getPropertyValue("--zoom")) || 1;

/** Says whether a finger moves the page sideways or turns it. */
export function noteWidth(screen: HTMLElement) {
  screen.toggleAttribute("data-pans", screen.scrollWidth > screen.clientWidth + 1);
}

/** Puts the pages back to their size, from the top. */
export function leaveWhole(screen: HTMLElement) {
  if (screen.style.getPropertyValue("--zoom")) screen.style.removeProperty("--zoom");
  if (screen.scrollTop !== 0 || screen.scrollLeft !== 0) screen.scrollTo({ top: 0, left: 0 });
  noteWidth(screen);
}

/** Enlarges the pages of a screen and keeps in its place what is under a spot of the window. */
export function zoomScreen(screen: HTMLElement, factor: number, spot?: Spot) {
  const zoom = Math.min(MAX, Math.max(1, zoomOf(screen) * factor));
  const box = screen.getBoundingClientRect();
  const { x, y } = spot ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  const pages = screen.firstElementChild;
  if (!pages) return;
  const before = pages.getBoundingClientRect();
  if (zoom === 1) screen.style.removeProperty("--zoom");
  else screen.style.setProperty("--zoom", `${zoom}`);
  const after = pages.getBoundingClientRect();
  screen.scrollBy({
    left: after.left + ((x - before.left) / before.width) * after.width - x,
    top: after.top + ((y - before.top) / before.height) * after.height - y,
    behavior: "instant",
  });
  noteWidth(screen);
}

const screenIn = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>("[data-screen]") : null;

/** Pinching, double click, the wheel with Ctrl, and moving an enlarged page with the mouse. */
export function followZoom(box: HTMLElement): () => void {
  const ended = new AbortController();
  const { signal } = ended;
  const canStop = { signal, passive: false };

  box.addEventListener(
    "wheel",
    (event) => {
      const screen = screenIn(event.target);
      if (!event.ctrlKey || !screen) return;
      event.preventDefault();
      zoomScreen(screen, Math.exp(-event.deltaY * 0.01), { x: event.clientX, y: event.clientY });
    },
    canStop,
  );

  let distance = 0;
  const pinch = (event: TouchEvent) => {
    const [one, two] = event.touches;
    const screen = screenIn(event.target);
    if (!one || !two || !screen) {
      distance = 0;
      return;
    }
    if (event.cancelable) event.preventDefault();
    const now = Math.hypot(one.clientX - two.clientX, one.clientY - two.clientY);
    const spot = { x: (one.clientX + two.clientX) / 2, y: (one.clientY + two.clientY) / 2 };
    if (distance > 0 && event.type === "touchmove") zoomScreen(screen, now / distance, spot);
    distance = now;
  };
  box.addEventListener("touchstart", pinch, canStop);
  box.addEventListener("touchmove", pinch, canStop);
  box.addEventListener("touchend", pinch, { signal });

  box.addEventListener(
    "dblclick",
    (event) => {
      const screen = screenIn(event.target);
      if (!screen || (event.target as Element).closest("a, button, [data-block-id][data-text]")) return;
      if (zoomOf(screen) > 1) {
        leaveWhole(screen);
        return;
      }
      const { left, width } = box.getBoundingClientRect();
      const place = (event.clientX - left) / width;
      if (place < SIDE || place > 1 - SIDE) return;
      zoomScreen(screen, DOUBLE, { x: event.clientX, y: event.clientY });
    },
    { signal },
  );

  let held: { screen: HTMLElement; from: Spot; last: Spot; isMoving: boolean } | null = null;
  let wasMoved = false;
  box.addEventListener(
    "pointerdown",
    (event) => {
      wasMoved = false;
      const screen = screenIn(event.target);
      const isOwn = (event.target as Element).closest("a, button, input, [data-text], [data-player]");
      if (event.pointerType !== "mouse" || event.button !== 0 || !screen || isOwn) return;
      const spot = { x: event.clientX, y: event.clientY };
      held = { screen, from: spot, last: spot, isMoving: false };
    },
    { signal },
  );
  window.addEventListener(
    "pointermove",
    (event) => {
      if (!held) return;
      const { screen, from, last } = held;
      const spot = { x: event.clientX, y: event.clientY };
      const canMove =
        screen.scrollWidth > screen.clientWidth + 1 || screen.scrollHeight > screen.clientHeight + 1;
      if (!held.isMoving && (!canMove || Math.hypot(spot.x - from.x, spot.y - from.y) < START)) return;
      held = { screen, from, last: spot, isMoving: true };
      wasMoved = true;
      screen.scrollBy({ left: last.x - spot.x, top: last.y - spot.y, behavior: "instant" });
    },
    { signal },
  );
  const release = () => {
    held = null;
  };
  window.addEventListener("pointerup", release, { signal });
  window.addEventListener("pointercancel", release, { signal });
  // Letting go of the page is not a click on it.
  box.addEventListener(
    "click",
    (event) => {
      if (wasMoved) event.stopPropagation();
      wasMoved = false;
    },
    { signal, capture: true },
  );
  return () => ended.abort();
}
