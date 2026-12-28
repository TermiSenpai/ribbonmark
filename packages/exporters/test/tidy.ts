import type { Block, ContentDocument, Inline, Mark, Media } from "@app/content";

const line = (text: string) => text.replace(/\s+/g, " ").trim();

function tidyMedia(media: Media) {
  const { src, alt, caption, credit, spoiler, placement, kind } = media;
  return {
    text: (media.kind === "image" && line(media.text ?? "")) || undefined,
    kind,
    src: src.replace(/^media\/|\.[a-z0-9]+$/g, ""),
    alt: line(alt),
    caption: line(caption ?? "") || undefined,
    credit: line(credit ?? "") || undefined,
    spoiler: spoiler || undefined,
    placement: placement === "column" ? undefined : placement,
  };
}

function tidyInlines(content: readonly Inline[], trims = true): unknown[] {
  const result: ({ text: string; marks: string } | string)[] = [];
  for (const inline of content) {
    const last = result.at(-1);
    if (inline.type === "break") result.push("break");
    else if (inline.type === "footnoteRef") result.push(`note ${inline.footnoteId}`);
    else {
      const marks = JSON.stringify((inline.marks ?? []).map((mark: Mark) => JSON.stringify(mark)).sort());
      if (typeof last === "object" && last.marks === marks) last.text += inline.text;
      else result.push({ text: inline.text, marks });
    }
  }
  const isGap = (item: (typeof result)[number] | undefined) =>
    item === "break" || (trims && typeof item === "object" && item.text.trim() === "");
  while (isGap(result[0])) result.shift();
  while (isGap(result.at(-1))) result.pop();
  const [first] = result;
  if (trims && typeof first === "object") first.text = first.text.trimStart();
  const last = result.at(-1);
  if (trims && typeof last === "object") last.text = last.text.trimEnd();
  return result;
}

/** In a conversation, a line that opens with a name in bold is one more message. */
function messages(block: Block): Block[] {
  if (block.type !== "paragraph") return [block];
  const parts: Inline[][] = [[]];
  block.content.forEach((inline, index) => {
    const next = block.content[index + 1];
    const isEnd =
      inline.type === "break" && next?.type === "text" && next.marks?.some((mark) => mark.type === "bold");
    if (isEnd) parts.push([]);
    else parts.at(-1)!.push(inline);
  });
  return parts.map((content) => ({ ...block, content }));
}

/** What two documents must share to say the same, whatever their ids. */
export function tidy(document: ContentDocument) {
  const blocks = (list: readonly Block[]): unknown[] => list.flatMap(block);
  const block = (item: Block): unknown[] => {
    switch (item.type) {
      case "paragraph":
      case "verse": {
        const content = tidyInlines(item.content, item.type === "paragraph");
        return content.length > 0 ? [{ type: item.type, content }] : [];
      }
      case "heading":
        return [{ type: item.type, level: item.level, content: tidyInlines(item.content) }];
      case "table":
        return [
          {
            type: item.type,
            header: item.header.map((cell) => tidyInlines(cell)),
            rows: item.rows.map((row) => row.map((cell) => tidyInlines(cell))),
          },
        ];
      case "quote":
        return [{ type: item.type, blocks: blocks(item.blocks) }];
      case "callout":
        return [
          {
            type: item.type,
            kind: item.kind,
            title: line(item.title ?? "") || undefined,
            blocks: blocks(item.kind === "chat" ? item.blocks.flatMap(messages) : item.blocks),
          },
        ];
      case "list":
        return [{ type: item.type, ordered: item.ordered, start: item.start, items: item.items.map(blocks) }];
      case "code":
        // The parser counts the indentation of a note as part of a line that only has spaces.
        return [{ ...item, id: undefined, text: item.text.replace(/^[ \t]+$/gm, "") }];
      case "media":
        return [{ type: item.type, media: tidyMedia(item.media) }];
      case "gallery":
        return [{ type: item.type, items: item.items.map(tidyMedia) }];
      default: {
        const { id: _, ...rest } = item;
        return [JSON.parse(JSON.stringify(rest))];
      }
    }
  };
  return {
    readingProfile: document.readingProfile,
    blocks: blocks(document.blocks),
    footnotes: document.footnotes.map((note) => ({ id: note.id, blocks: blocks(note.blocks) })),
  };
}
