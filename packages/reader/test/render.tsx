import type { Block, ContentDocument, Media } from "@app/content";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { onTestFinished, vi } from "vitest";
import { ChapterView, type ChapterViewProps, type ReaderLabels } from "../src/index.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export const labels: ReaderLabels = {
  unsupported: "UNSUPPORTED",
  mediaFailed: "FAILED",
  retry: "RETRY",
  download: "DOWNLOAD",
  openImage: "OPEN",
  moreImages: (count) => `MORE ${count}`,
  playAnimation: "MOVE",
  pauseAnimation: "FREEZE",
  close: "CLOSE",
  footnotes: "NOTES",
  backToText: "BACK",
  footnote: (id) => `NOTE ${id}`,
  seeNote: "SEE NOTE",
  bookmark: "BOOKMARK",
  page: (number) => `PAGE ${number}`,
  callout: {
    letter: "LETTER",
    chat: "CHAT",
    system: "SYSTEM",
    "author-note": "AUTHOR",
    spoiler: "SPOILER",
    details: "MORE",
  },
  player: {
    play: "PLAY",
    pause: "PAUSE",
    mute: "MUTE",
    unmute: "UNMUTE",
    position: "TIME",
    speed: (rate) => `SPEED ${rate}`,
    captions: "CAPTIONS",
    pictureInPicture: "PIP",
    fullscreen: "FULL",
    exitFullscreen: "EXIT FULL",
  },
  viewer: {
    previous: "PREVIOUS",
    next: "NEXT",
    zoomIn: "IN",
    zoomOut: "OUT",
    count: (number, total) => `${number} OF ${total}`,
  },
};

export const text = (value: string, ...marks: { type: "bold" | "italic" }[]) => ({
  type: "text" as const,
  text: value,
  marks,
});
export const paragraph = (id: string, ...content: (string | ReturnType<typeof text>)[]): Block => ({
  id,
  type: "paragraph",
  content: content.map((item) => (typeof item === "string" ? text(item) : item)),
});
export const media = (id: string, value: Media): Block => ({ id, type: "media", media: value });
export const image = (src: string, more: Partial<Extract<Media, { kind: "image" }>> = {}): Media => ({
  kind: "image",
  src,
  alt: src.toUpperCase(),
  ...more,
});

export async function render(
  blocks: Block[],
  footnotes: ContentDocument["footnotes"] = [],
  more: Partial<ChapterViewProps> = {},
) {
  const document_: ContentDocument = { version: 1, blocks, footnotes };
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const update = (props: Partial<ChapterViewProps> = {}) =>
    act(() =>
      root.render(
        <ChapterView
          document={document_}
          title="Uno"
          language="es"
          labels={labels}
          assetUrl={assetUrl}
          stillUrl={stillUrl}
          viewerTitle="La sal, cap. 1"
          {...more}
          {...props}
        />,
      ),
    );
  await update();
  onTestFinished(async () => {
    await act(() => root.unmount());
    host.remove();
  });
  const button = (name: string) =>
    [...host.querySelectorAll<HTMLElement>("button, summary, a")].find((element) =>
      (element.getAttribute("aria-label") ?? element.textContent ?? "").startsWith(name),
    );
  const click = async (name: string) => {
    const element = button(name);
    if (!element) throw new Error(`There is no "${name}"`);
    await act(() => element.click());
  };
  return { host, document: document_, update, button, click };
}
const assetUrl = (id: string) => `/a/${id}`;
const stillUrl = (id: string) => `/a/${id}/still`;

/** What jsdom does not have. Returns the controls of the pretended browser. */
export function pretendBrowser({ reducedMotion = false } = {}) {
  const watchers = new Set<{ target: Element; notify: (visible: boolean) => void }>();
  class Observer {
    private readonly callback: IntersectionObserverCallback;
    constructor(callback: IntersectionObserverCallback) {
      this.callback = callback;
    }
    observe(target: Element) {
      watchers.add({
        target,
        notify: (isIntersecting) =>
          this.callback(
            [{ target, isIntersecting } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          ),
      });
    }
    disconnect() {}
  }
  vi.stubGlobal("IntersectionObserver", Observer);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduced-motion") && reducedMotion,
    addEventListener() {},
    removeEventListener() {},
  }));
  const paused = new WeakMap<object, boolean>();
  const media = HTMLMediaElement.prototype;
  vi.spyOn(media, "paused", "get").mockImplementation(function (this: HTMLMediaElement) {
    return paused.get(this) ?? true;
  });
  vi.spyOn(media, "play").mockImplementation(async function (this: HTMLMediaElement) {
    paused.set(this, false);
    this.dispatchEvent(new Event("play"));
  });
  vi.spyOn(media, "pause").mockImplementation(function (this: HTMLMediaElement) {
    if (paused.get(this) ?? true) return;
    paused.set(this, true);
    this.dispatchEvent(new Event("pause"));
  });
  const element = HTMLElement.prototype as HTMLElement & Record<string, unknown>;
  const popovers = new WeakSet<object>();
  const toggle = (target: HTMLElement, open: boolean) => {
    if (popovers.has(target) === open) return;
    if (open) popovers.add(target);
    else popovers.delete(target);
    target.toggleAttribute("data-open", open);
    target.dispatchEvent(Object.assign(new Event("toggle"), { newState: open ? "open" : "closed" }));
  };
  element.showPopover = function (this: HTMLElement) {
    toggle(this, true);
  };
  element.hidePopover = function (this: HTMLElement) {
    toggle(this, false);
  };
  const dialog = HTMLDialogElement.prototype;
  dialog.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  dialog.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
  onTestFinished(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  return {
    look: (target: Element, visible: boolean) =>
      act(() => {
        for (const watcher of watchers) if (watcher.target === target) watcher.notify(visible);
      }),
  };
}
