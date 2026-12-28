/** Codes, not sentences: the client translates them. */
export type ImportWarning = {
  code:
    | "chapter.missingTitle"
    | "chapter.empty"
    | "chapter.unknownBlock"
    | "media.missingDescription"
    | "media.remote"
    | "media.outsideWork"
    | "media.unknownType"
    | "media.notFound"
    | "work.unreadable"
    | "work.invalidField";
  detail?: string;
};
