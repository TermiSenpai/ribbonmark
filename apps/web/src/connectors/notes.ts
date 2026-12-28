import { type Annotation, markColors } from "@app/api-contract";
import type { TFunction } from "i18next";

export const colorOptions = (t: TFunction) =>
  markColors.map((value) => ({ value, label: t(`notes.${value}`) }));

export const isPlaced = (note: Annotation) => note.located && note.chapterAvailable;

export const noteKinds = ["all", "highlights", "withNote", "bookmarks"] as const;
export type NoteKind = (typeof noteKinds)[number];
export type NoteFilter = {
  kind: NoteKind;
  color: Annotation["color"];
  workId: string | null;
  order: "recent" | "reading";
};

const matches: Record<NoteKind, (note: Annotation) => boolean> = {
  all: () => true,
  highlights: (note) => note.kind === "highlight",
  withNote: (note) => note.note !== "",
  bookmarks: (note) => note.kind === "bookmark",
};

export function filterNotes(notes: readonly Annotation[], { kind, color, workId, order }: NoteFilter) {
  const chosen = notes.filter(
    (note) =>
      matches[kind](note) &&
      (color === null || note.color === color) &&
      (workId === null || note.workId === workId),
  );
  return order === "recent" ? chosen.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : chosen;
}
