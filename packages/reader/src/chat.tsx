import type { Block, Inline } from "@app/content";
import styles from "./chapter-view.module.css";
import { InlineView, type NoteLink } from "./inline-view.tsx";

type Message = Extract<Block, { type: "paragraph" }>;

const isBold = (inline: Inline | undefined) =>
  inline?.type === "text" && (inline.marks ?? []).some((mark) => mark.type === "bold");

/** Name at the start of a message, and the colon and spaces after it, which are in the text but not drawn. */
function split({ content }: Message): { speaker: string; colon: string; rest: Inline[] } | null {
  const [first, next, ...rest] = content;
  if (first?.type !== "text" || !isBold(first)) return null;
  const [, speaker = "", inside = ""] = /^(.*?)(:?\s*)$/s.exec(first.text) ?? [];
  if (next?.type !== "text") return { speaker, colon: inside, rest: next ? [next, ...rest] : rest };
  const outside = /^\s*:?\s*/.exec(next.text)![0];
  return {
    speaker,
    colon: inside + outside,
    rest: [{ ...next, text: next.text.slice(outside.length) }, ...rest],
  };
}

/** Side of each message: with two speakers, the second one to talk is on the other side. */
export function chatSides(blocks: readonly Block[]): ("start" | "end")[] {
  const speakers = blocks.map((block) => (block.type === "paragraph" ? split(block)?.speaker : undefined));
  const names = [...new Set(speakers.filter((name) => name !== undefined))];
  let last: string | undefined;
  return speakers.map((name) => {
    last = name ?? last;
    return names.length === 2 && last === names[1] ? "end" : "start";
  });
}

export function ChatMessage({
  block,
  side,
  note,
}: {
  block: Message;
  side: "start" | "end";
  note: NoteLink;
}) {
  const parts = split(block);
  return (
    <p data-block-id={block.id} data-text="" data-side={side} className={styles.message}>
      {parts && (
        <>
          <strong>{parts.speaker}</strong>
          {parts.colon && <span className={styles.colon}>{parts.colon}</span>}
        </>
      )}
      <InlineView
        blockId={block.id}
        offset={parts ? parts.speaker.length + parts.colon.length : 0}
        content={parts ? parts.rest : block.content}
        note={note}
      />
    </p>
  );
}
