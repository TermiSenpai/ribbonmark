import type { Block, ContentDocument, Inline, Media } from "./schema.ts";

/** Blocks that hold running text themselves, so a reading position can point inside them. */
export type TextBlock = Extract<Block, { type: "paragraph" | "heading" | "verse" | "code" }>;

export function inlineText(content: readonly Inline[]): string {
  let text = "";
  for (const inline of content) {
    if (inline.type === "text") text += inline.text;
    else if (inline.type === "break") text += "\n";
  }
  return text;
}

export function childBlocks(block: Block): Block[] {
  switch (block.type) {
    case "quote":
    case "callout":
      return block.blocks;
    case "list":
      return block.items.flat();
    default:
      return [];
  }
}

/** Text of a block and everything inside it. */
export function blockText(block: Block): string {
  switch (block.type) {
    case "paragraph":
    case "heading":
    case "verse":
      return inlineText(block.content);
    case "code":
      return block.text;
    case "table":
      return [block.header, ...block.rows].map((row) => row.map(inlineText).join("\t")).join("\n");
    default:
      return childBlocks(block).map(blockText).join("\n");
  }
}

/** What the pictures of a block say. Their descriptions are not part of the work. */
export function pictureText(block: Block): string {
  const items = block.type === "media" ? [block.media] : block.type === "gallery" ? block.items : [];
  return items.flatMap((item) => (item.kind === "image" && item.text) || []).join("\n");
}

/** Every block in reading order, containers before their children. */
export function allBlocks(document: ContentDocument): Block[] {
  const result: Block[] = [];
  const visit = (block: Block) => {
    result.push(block);
    childBlocks(block).forEach(visit);
  };
  document.blocks.forEach(visit);
  return result;
}

export function textBlocks(document: ContentDocument): TextBlock[] {
  return allBlocks(document).filter(
    (block): block is TextBlock =>
      block.type === "paragraph" ||
      block.type === "heading" ||
      block.type === "verse" ||
      block.type === "code",
  );
}

export function documentMedia(document: ContentDocument): Media[] {
  const notes = document.footnotes.flatMap(({ blocks }) => allBlocks({ ...document, blocks }));
  const blocks = [...allBlocks(document), ...notes];
  return blocks.flatMap((block) =>
    block.type === "media" ? [block.media] : block.type === "gallery" ? block.items : [],
  );
}

export function countWords(document: ContentDocument): number {
  let count = 0;
  for (const block of allBlocks(document)) {
    if (childBlocks(block).length > 0) continue;
    count += (blockText(block) || pictureText(block)).match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
  }
  return count;
}
