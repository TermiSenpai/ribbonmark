import type { ContentDocument } from "@app/content";
import { allBlocks, blockText, textBlocks } from "@app/content";
import { Bookmark, MessageSquareText } from "lucide-react";
import { createContext, use, useRef } from "react";
import styles from "./chapter-view.module.css";
import { NOT_TEXT } from "./dom-text.ts";
import { useReader } from "./reader-context.ts";

type Point = { blockId: string; offset: number };

/** Something the reader left on the text. */
export type TextMark = {
  id: string;
  kind: "highlight" | "bookmark";
  color?: string | undefined;
  hasNote: boolean;
  start: Point;
  end: Point;
};

/** A stretch of a block with a single highlight in view. `hasNote` is only true at its very end. */
type Segment = { id: string; color: string | undefined; from: number; to: number; hasNote: boolean };
export type BlockMarks = { segments: Segment[]; bookmarks: number[] };
type MarksByBlock = ReadonlyMap<string, BlockMarks>;

export const MarksContext = createContext<MarksByBlock>(new Map());
export const useBlockMarks = (blockId: string) => use(MarksContext).get(blockId);

/** What each block has to draw. A block whose marks did not change gets the very same object. */
export function useMarksByBlock(document: ContentDocument, marks: readonly TextMark[]): MarksByBlock {
  const last = useRef<{ document: ContentDocument; marks: readonly TextMark[]; result: MarksByBlock }>(null);
  if (last.current?.document === document && last.current.marks === marks) return last.current.result;
  const before = last.current?.result;
  const result = new Map(
    [...marksByBlock(document, marks)].map(([id, next]) => {
      const previous = before?.get(id);
      return [id, previous && JSON.stringify(previous) === JSON.stringify(next) ? previous : next];
    }),
  );
  last.current = { document, marks, result };
  return result;
}

function marksByBlock(document: ContentDocument, marks: readonly TextMark[]): Map<string, BlockMarks> {
  const result = new Map<string, BlockMarks>();
  if (marks.length === 0) return result;
  const of = (id: string) => {
    const known = result.get(id) ?? { segments: [], bookmarks: [] };
    result.set(id, known);
    return known;
  };
  const texts = [document.blocks, document.footnotes.flatMap((note) => note.blocks)].flatMap((blocks) =>
    textBlocks({ ...document, blocks }).map((block) => ({ id: block.id, length: blockText(block).length })),
  );
  const order = new Map(texts.map(({ id }, index) => [id, index]));
  const known = new Set(allBlocks(document).map((block) => block.id));
  for (const { id, kind, color, hasNote, start, end } of marks) {
    if (kind === "bookmark") {
      if (known.has(start.blockId)) of(start.blockId).bookmarks.push(start.offset);
      continue;
    }
    const first = order.get(start.blockId);
    const last = order.get(end.blockId);
    if (first === undefined || last === undefined) continue;
    for (let index = first; index <= last; index++) {
      const block = texts[index]!;
      const from = index === first ? start.offset : 0;
      const to = index === last ? end.offset : block.length;
      if (from >= to) continue;
      const marked = of(block.id);
      marked.segments = [
        ...marked.segments.flatMap((segment) => without(segment, from, to)),
        { id, color, from, to, hasNote: hasNote && index === last },
      ];
    }
  }
  return result;
}

/** What is left of a stretch when a newer one covers part of it. */
function without(segment: Segment, from: number, to: number): Segment[] {
  if (segment.to <= from || segment.from >= to) return [segment];
  const parts = [
    { ...segment, to: Math.min(segment.to, from), hasNote: segment.hasNote && segment.to <= from },
    { ...segment, from: Math.max(segment.from, to) },
  ];
  return parts.filter((part) => part.from < part.to);
}

/** Opens a note from the text. It is the way in for the keyboard and for screen readers. */
export function NoteSign({ id }: { id: string }) {
  const { labels } = useReader();
  return (
    <button
      type="button"
      className={styles.noteSign}
      data-mark-id={id}
      aria-label={labels.seeNote}
      title={labels.seeNote}
      {...{ [NOT_TEXT]: "" }}
    >
      <MessageSquareText aria-hidden />
    </button>
  );
}

/** A ribbon in the margin, at the height of the line. */
export function Ribbon() {
  const { labels } = useReader();
  return (
    <span className={styles.ribbon} role="img" aria-label={labels.bookmark} {...{ [NOT_TEXT]: "" }}>
      <Bookmark aria-hidden />
    </span>
  );
}

export function BlockRibbon({ blockId }: { blockId: string }) {
  return useBlockMarks(blockId)?.bookmarks.length ? <Ribbon /> : null;
}
