import type { CalloutKind } from "@app/content";

/** Text the reader shows by itself. It arrives translated. */
export type ReaderLabels = {
  unsupported: string;
  mediaFailed: string;
  retry: string;
  openImage: string;
  close: string;
  footnotes: string;
  backToText: string;
  footnote: (id: string) => string;
  callout: Record<CalloutKind, string>;
};
