import type { Block, ContentDocument, Footnote, Inline, Mark, Media } from "@app/content";
import { CONTENT_VERSION } from "@app/content";
import { Fragment, type Node, type Mark as NodeMark } from "prosemirror-model";
import { TableMap } from "prosemirror-tables";
import { schema } from "./schema.ts";

/** A block that was not in the chapter yet. */
export type NewBlock = Block extends infer B ? (B extends Block ? Omit<B, "id"> : never) : never;

/** A chapter as the editor works with it. Every block takes its id along. */
export function toEditor(document: ContentDocument): Node {
  return schema.nodes.doc.create({ readingProfile: document.readingProfile ?? null }, [
    ...blockNodes(document.blocks),
    ...document.footnotes.map((note) =>
      schema.nodes.footnote.create({ noteId: note.id }, blockNodes(note.blocks)),
    ),
  ]);
}

/** The editor always needs somewhere to write. */
const blockNodes = (blocks: readonly Block[]) =>
  blocks.length > 0 ? blocks.map(blockNode) : [schema.nodes.paragraph.create()];

/** A block to put in the text. Without an id, it gets one when it arrives. */
export function blockNode(block: Block | NewBlock): Node {
  const { nodes } = schema;
  const id = "id" in block ? block.id : null;
  switch (block.type) {
    case "paragraph":
    case "verse":
      return nodes[block.type].create({ id }, inlineNodes(block.content));
    case "heading":
      return nodes.heading.create({ id, level: block.level }, inlineNodes(block.content));
    case "code":
      return nodes.codeBlock.create(
        { id, language: block.language ?? null },
        block.text ? schema.text(block.text) : null,
      );
    case "sceneBreak":
      return nodes.sceneBreak.create({ id });
    case "list": {
      const items = block.items.length > 0 ? block.items : [[]];
      return nodes.list.create(
        { id, ordered: block.ordered, start: block.start ?? null },
        items.map((item) => nodes.listItem.create(null, blockNodes(item))),
      );
    }
    case "quote":
      return nodes.quote.create({ id }, blockNodes(block.blocks));
    case "callout":
      return nodes.callout.create(
        { id, kind: block.kind, title: block.title ?? null },
        blockNodes(block.blocks),
      );
    case "table": {
      const columns = Math.max(1, block.header.length, ...block.rows.map((row) => row.length));
      return nodes.table.create(
        { id },
        [block.header, ...block.rows].map((row, index) =>
          nodes.table_row.create(
            null,
            Array.from({ length: columns }, (_, column) =>
              nodes[index === 0 ? "table_header" : "table_cell"].create(null, inlineNodes(row[column] ?? [])),
            ),
          ),
        ),
      );
    }
    case "media":
      return nodes.media.create({ id, media: block.media });
    case "gallery":
      return nodes.gallery.create({ id, items: block.items });
    case "unknown":
      return nodes.unknown.create({ id, original: { originalType: block.originalType, raw: block.raw } });
  }
}

function inlineNodes(content: readonly Inline[]): Fragment {
  return Fragment.fromArray(
    content.flatMap((inline) => {
      if (inline.type === "break") return [schema.nodes.break.create()];
      if (inline.type === "footnoteRef") {
        return [schema.nodes.footnoteRef.create({ noteId: inline.footnoteId })];
      }
      return inline.text ? [schema.text(inline.text, (inline.marks ?? []).map(toMark))] : [];
    }),
  );
}

function toMark({ type, ...attrs }: Mark): NodeMark {
  return schema.marks[type].create(attrs);
}

const uuid = () => crypto.randomUUID();

/** What the editor holds, ready to be saved. `createId` is for a block that did not get an id yet. */
export function fromEditor(doc: Node, createId: () => string = uuid): ContentDocument {
  const blocks: Block[] = [];
  const notes = new Map<string, Footnote>();
  doc.forEach((node) => {
    if (node.type !== schema.nodes.footnote) blocks.push(toBlock(node, createId));
    else notes.set(node.attrs.noteId, { id: node.attrs.noteId, blocks: childrenOf(node, createId) });
  });
  const called = noteOrder(doc).flatMap((id) => notes.get(id) ?? []);
  return {
    version: CONTENT_VERSION,
    blocks,
    footnotes: [...new Set([...called, ...notes.values()])],
    ...(doc.attrs.readingProfile ? { readingProfile: doc.attrs.readingProfile } : {}),
  };
}

/** Ids of the footnotes in the order in which the text calls them, each one once. */
export function noteOrder(doc: Node): string[] {
  const order = new Set<string>();
  doc.descendants((node) => {
    if (node.type === schema.nodes.footnoteRef) order.add(node.attrs.noteId);
  });
  return [...order];
}

function childrenOf(node: Node, createId: () => string): Block[] {
  return node.children.map((child) => toBlock(child, createId));
}

function toBlock(node: Node, createId: () => string): Block {
  const id = (node.attrs.id as string | null) ?? createId();
  const { attrs } = node;
  switch (node.type.name) {
    case "paragraph":
      return { id, type: "paragraph", content: toInlines(node) };
    case "verse":
      return { id, type: "verse", content: toInlines(node) };
    case "heading":
      return { id, type: "heading", level: attrs.level, content: toInlines(node) };
    case "codeBlock":
      return {
        id,
        type: "code",
        text: node.textContent,
        ...(attrs.language ? { language: attrs.language } : {}),
      };
    case "sceneBreak":
      return { id, type: "sceneBreak" };
    case "list":
      return {
        id,
        type: "list",
        ordered: attrs.ordered,
        ...(attrs.start === null ? {} : { start: attrs.start }),
        items: node.children.map((item) => childrenOf(item, createId)),
      };
    case "quote":
      return { id, type: "quote", blocks: childrenOf(node, createId) };
    case "callout":
      return {
        id,
        type: "callout",
        kind: attrs.kind,
        ...(attrs.title ? { title: attrs.title } : {}),
        blocks: childrenOf(node, createId),
      };
    case "table": {
      const [header = [], ...rows] = tableRows(node);
      return { id, type: "table", header, rows };
    }
    case "media":
      return { id, type: "media", media: attrs.media as Media };
    case "gallery":
      return { id, type: "gallery", items: attrs.items as Media[] };
    case "unknown":
      return { id, type: "unknown", ...(attrs.original as { originalType: string; raw: unknown }) };
    default:
      throw new Error(`Not a block: ${node.type.name}`);
  }
}

/** Tables of ours have no joined cells, but a pasted one can: its text goes in the first place it took. */
function tableRows(table: Node): Inline[][][] {
  const map = TableMap.get(table);
  const seen = new Set<number>();
  return Array.from({ length: map.height }, (_, row) =>
    Array.from({ length: map.width }, (_, column) => {
      const position = map.map[row * map.width + column]!;
      if (seen.has(position)) return [];
      seen.add(position);
      return toInlines(table.nodeAt(position)!);
    }),
  );
}

function toInlines(node: Node): Inline[] {
  return node.children.map((child): Inline => {
    if (child.type === schema.nodes.break) return { type: "break" };
    if (child.type === schema.nodes.footnoteRef) {
      return { type: "footnoteRef", footnoteId: child.attrs.noteId };
    }
    const marks = child.marks.map((mark) => ({ type: mark.type.name, ...mark.attrs }) as Mark);
    return { type: "text", text: child.text!, ...(marks.length > 0 ? { marks } : {}) };
  });
}
