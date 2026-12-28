import type { CalloutKind } from "@app/content";

/** Text the reader shows by itself. It arrives translated. */
export type ReaderLabels = {
  unsupported: string;
  mediaFailed: string;
  retry: string;
  download: string;
  openImage: string;
  moreImages: (count: number) => string;
  playAnimation: string;
  pauseAnimation: string;
  close: string;
  footnotes: string;
  backToText: string;
  footnote: (id: string) => string;
  seeNote: string;
  bookmark: string;
  /** What a page of pictures is called when nobody described it. */
  page: (number: number) => string;
  callout: Record<CalloutKind, string>;
  player: {
    play: string;
    pause: string;
    mute: string;
    unmute: string;
    position: string;
    speed: (rate: string) => string;
    captions: string;
    pictureInPicture: string;
    fullscreen: string;
    exitFullscreen: string;
  };
  viewer: {
    previous: string;
    next: string;
    zoomIn: string;
    zoomOut: string;
    count: (number: number, total: number) => string;
  };
};
