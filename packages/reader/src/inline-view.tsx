import type { Inline, Mark } from "@app/content";
import { Fragment, memo, type ReactNode } from "react";
import styles from "./chapter-view.module.css";
import { NOT_TEXT } from "./dom-text.ts";
import { type BlockMarks, NoteSign, Ribbon, useBlockMarks } from "./marks.tsx";

/** A longer run would leave a hole in the line above if it could not be broken. */
const MAX_UNBROKEN = 24;

export type NoteLink = (id: string) => {
  number: number;
  label: string;
  id: string;
  onOpen: (from: HTMLElement) => void;
};

type InlineProps = { content: readonly Inline[]; note: NoteLink };

/** Text of a block with the reader's highlights on it. */
export function InlineView({
  blockId,
  offset = 0,
  ...text
}: InlineProps & { blockId: string; offset?: number }) {
  const marks = useBlockMarks(blockId);
  return marks ? <MarkedInline {...text} marks={marks} offset={offset} /> : <PlainInline {...text} />;
}

/** Cuts the text where a highlight starts or ends. Every piece keeps its own format. */
const MarkedInline = memo(function MarkedInline({
  content,
  note,
  marks,
  offset,
}: InlineProps & { marks: BlockMarks; offset: number }) {
  const edges = [...marks.segments.flatMap(({ from, to }) => [from, to]), ...marks.bookmarks];
  const result: ReactNode[] = [];
  let position = offset;
  let bookmarks = marks.bookmarks;
  for (const [index, inline] of content.entries()) {
    const length = inline.type === "text" ? inline.text.length : inline.type === "break" ? 1 : 0;
    const start = position;
    const end = start + length;
    const cuts = [start, ...edges.filter((edge) => edge > start && edge < end), end];
    for (const [from, to] of pairs([...new Set(cuts)].sort((a, b) => a - b))) {
      const segment = marks.segments.find((candidate) => candidate.from <= from && candidate.to >= to);
      const piece =
        inline.type === "text" ? { ...inline, text: inline.text.slice(from - start, to - start) } : inline;
      const text = <PlainInline content={[piece]} note={note} />;
      const key = `${index}:${from}`;
      const isBookmarked = bookmarks.some((bookmark) => bookmark < to);
      if (isBookmarked) bookmarks = bookmarks.filter((bookmark) => bookmark >= to);
      result.push(
        <Fragment key={key}>
          {isBookmarked && <Ribbon />}
          {segment && inline.type === "text" ? (
            <mark className={styles.mark} data-mark-id={segment.id} data-color={segment.color}>
              {text}
            </mark>
          ) : (
            text
          )}
          {segment?.hasNote && segment.to === to && inline.type === "text" && <NoteSign id={segment.id} />}
        </Fragment>,
      );
    }
    if (length === 0) result.push(<PlainInline key={`${index}`} content={[inline]} note={note} />);
    position = end;
  }
  return bookmarks.length > 0 ? [<Ribbon key="ribbon" />, ...result] : result;
});

const pairs = (list: number[]) => list.slice(1).map((to, index) => [list[index]!, to] as const);

export const PlainInline = memo(function PlainInline({ content, note }: InlineProps) {
  return content.map((inline, index) => {
    // The order of the pieces is the only thing that identifies them, and it never changes in place.
    const key = `${index}`;
    if (inline.type === "break") return <br key={key} />;
    if (inline.type === "footnoteRef") {
      const { number, label, id, onOpen } = note(inline.footnoteId);
      return (
        <sup key={key} {...{ [NOT_TEXT]: "" }}>
          <button
            type="button"
            id={id}
            className={styles.noteRef}
            aria-label={label}
            onClick={(event) => onOpen(event.currentTarget)}
          >
            {number}
          </button>
        </sup>
      );
    }
    return (
      <Fragment key={key}>{(inline.marks ?? []).reduceRight(applyMark, keepDashes(inline.text))}</Fragment>
    );
  });
});

/** Dialogue dashes stay with their word: a browser may otherwise leave one alone at the end of a line. */
function keepDashes(text: string): ReactNode {
  if (!text.includes("—")) return text;
  return text.split(/(\S*—\S*)/).map((part, index) =>
    part.includes("—") && part.length <= MAX_UNBROKEN ? (
      <span key={`${index}`} className={styles.together}>
        {part}
      </span>
    ) : (
      part
    ),
  );
}

function applyMark(children: ReactNode, mark: Mark): ReactNode {
  switch (mark.type) {
    case "bold":
      return <strong>{children}</strong>;
    case "italic":
      return <em>{children}</em>;
    case "underline":
      return <u>{children}</u>;
    case "strike":
      return <s>{children}</s>;
    case "superscript":
      return <sup>{children}</sup>;
    case "code":
      return <code>{children}</code>;
    case "language":
      return <span lang={mark.lang}>{children}</span>;
    case "link":
      return (
        <a href={mark.href} target="_blank" rel="noopener noreferrer">
          {children}
        </a>
      );
  }
}
