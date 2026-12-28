import type { CalloutKind, Media, Placement } from "@app/content";
import type { ReaderLabels } from "@app/reader";

/** Everything that can be put in the text, by the name used in the code. */
export const insertions = [
  "heading2",
  "heading3",
  "heading4",
  "image",
  "gallery",
  "video",
  "audio",
  "quote",
  "bulletList",
  "orderedList",
  "sceneBreak",
  "footnote",
  "verse",
  "table",
  "letter",
  "chat",
  "system",
  "author-note",
  "spoiler",
  "details",
  "code",
] as const;
export type Insertion = (typeof insertions)[number];

/** Text of the editor. It arrives translated. */
export type EditorLabels = {
  reader: ReaderLabels;
  /** Name of the place where the text is written. */
  text: string;
  toolbar: string;
  undo: string;
  redo: string;
  textType: string;
  paragraph: string;
  bold: string;
  italic: string;
  underline: string;
  strike: string;
  link: string;
  language: string;
  insert: string;
  more: string;
  nothingFound: string;
  insertions: Record<Insertion, string>;
  /** Other words to find each one by. */
  insertionWords: Partial<Record<Insertion, string>>;
  callouts: Record<CalloutKind, string>;
  upload: { progress: (name: string, percent: string) => string; cancel: string };
  linkDialog: {
    title: string;
    address: string;
    invalid: string;
    save: string;
    remove: string;
    cancel: string;
  };
  languageDialog: {
    title: string;
    text: string;
    language: string;
    none: string;
    save: string;
    cancel: string;
  };
  details: {
    title: Record<Media["kind"] | "gallery" | "table" | "callout", string>;
    edit: string;
    alt: string;
    altHint: string;
    /** A sound is not described: it has a title. */
    name: string;
    caption: string;
    credit: string;
    /** What can be read inside a picture. */
    written: string;
    writtenHint: string;
    placement: string;
    placements: Record<Placement, string>;
    spoiler: string;
    spoilerHint: string;
    replace: string;
    poster: string;
    addPoster: string;
    captions: string;
    addCaptions: string;
    removeCaptions: string;
    remove: Record<Media["kind"] | "gallery" | "table" | "callout", string>;
    picture: (number: number) => string;
    addPictures: string;
    moveHandle: (name: string) => string;
    moved: (name: string, place: number, total: number) => string;
    removePicture: (name: string) => string;
    calloutKind: string;
    calloutTitle: string;
    calloutTitleHint: string;
    rowAbove: string;
    rowBelow: string;
    columnBefore: string;
    columnAfter: string;
    removeRow: string;
    removeColumn: string;
    uploading: string;
  };
};
