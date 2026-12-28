import type { Block, ContentDocument, Media } from "./schema.ts";

/** Changes every picture, video and sound of a chapter, footnotes included. */
export function mapMedia(document: ContentDocument, change: (media: Media) => Media): ContentDocument {
  const visit = (block: Block): Block => {
    switch (block.type) {
      case "media":
        return { ...block, media: change(block.media) };
      case "gallery":
        return { ...block, items: block.items.map(change) };
      case "quote":
      case "callout":
        return { ...block, blocks: block.blocks.map(visit) };
      case "list":
        return { ...block, items: block.items.map((item) => item.map(visit)) };
      default:
        return block;
    }
  };
  return {
    ...document,
    blocks: document.blocks.map(visit),
    footnotes: document.footnotes.map((note) => ({ ...note, blocks: note.blocks.map(visit) })),
  };
}

/** The lines left empty while writing, which a reader would see as holes. */
export function withoutEmptyLines(document: ContentDocument): ContentDocument {
  const clean = (blocks: readonly Block[]): Block[] =>
    blocks.flatMap((block): Block[] => {
      switch (block.type) {
        case "paragraph":
        case "heading":
        case "verse":
          return block.content.some((inline) => inline.type !== "text" || inline.text.trim()) ? [block] : [];
        case "code":
          return block.text.trim() ? [block] : [];
        case "quote":
        case "callout": {
          const inner = clean(block.blocks);
          return inner.length > 0 ? [{ ...block, blocks: inner }] : [];
        }
        case "list": {
          const items = block.items.map(clean).filter((item) => item.length > 0);
          return items.length > 0 ? [{ ...block, items }] : [];
        }
        case "gallery":
          return block.items.length > 0 ? [block] : [];
        default:
          return [block];
      }
    });
  return { ...document, blocks: clean(document.blocks) };
}
