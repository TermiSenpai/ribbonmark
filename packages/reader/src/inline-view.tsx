import type { Inline, Mark } from "@app/content";
import { Fragment, type ReactNode } from "react";
import styles from "./chapter-view.module.css";
import { NOT_TEXT } from "./dom-text.ts";

/** A longer run would leave a hole in the line above if it could not be broken. */
const MAX_UNBROKEN = 24;

export type NoteLink = (id: string) => {
  number: number;
  label: string;
  id: string;
  onOpen: (from: HTMLElement) => void;
};

export function InlineView({ content, note }: { content: readonly Inline[]; note: NoteLink }) {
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
}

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
