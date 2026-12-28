import type { Block, ContentDocument, Inline, Mark, Media } from "@app/content";
import type { BlockContent, Paragraph, PhrasingContent, Root, RootContent } from "mdast";
import { type ContainerDirective, directiveToMarkdown } from "mdast-util-directive";
import { gfmToMarkdown } from "mdast-util-gfm";
import { toMarkdown } from "mdast-util-to-markdown";

export type ExportedChapter = { title: string | null; document: ContentDocument };
/** Where each file is, from the folder of the chapter. */
export type MediaPath = (media: Media) => string;

const directives = directiveToMarkdown();
const extensions = [
  gfmToMarkdown({ tablePipeAlign: false }),
  {
    ...directives,
    // Only the blocks are read back, so a colon in the middle of a sentence is just a colon.
    unsafe: (directives.unsafe ?? []).filter(
      ({ atBreak, inConstruct }) => atBreak || inConstruct?.includes("containerDirectiveLabel"),
    ),
  },
];

/** The same Markdown that the folders of an author have: reading it back gives the same document. */
export function chapterToMarkdown({ title, document }: ExportedChapter, pathOf: MediaPath): string {
  const writer = new Writer(new Set(document.footnotes.map((note) => note.id)), pathOf);
  const tree: Root = {
    type: "root",
    children: [
      ...(oneLine(title)
        ? [{ type: "heading", depth: 1, children: [literal(oneLine(title))] } satisfies RootContent]
        : []),
      ...writer.blocks(document.blocks),
      ...document.footnotes.map(
        ({ id, blocks }): RootContent => ({
          type: "footnoteDefinition",
          identifier: id,
          label: id,
          children: writer.blocks(blocks),
        }),
      ),
    ],
  };
  const own = document.readingProfile ? `---\nreadingProfile: ${document.readingProfile}\n---\n\n` : "";
  const text = toMarkdown(tree, {
    bullet: "-",
    bulletOther: "+",
    emphasis: "*",
    rule: "*",
    fences: true,
    extensions,
  });
  return own + text;
}

const literal = (value: string): PhrasingContent => ({ type: "text", value });
const html = (value: string): PhrasingContent => ({ type: "html", value });
const oneLine = (value: string | null | undefined) => (value ?? "").replace(/\s+/g, " ").trim();

/** How a line break is written: not every place of Markdown can have one. */
type Lines = "hard" | "soft" | "tag";

/** From the outside in. Code has to be the last one: nothing is read inside it. */
const markOrder: Mark["type"][] = [
  "link",
  "language",
  "underline",
  "superscript",
  "strike",
  "bold",
  "italic",
  "code",
];

class Writer {
  private readonly notes: ReadonlySet<string>;
  private readonly pathOf: MediaPath;

  constructor(notes: ReadonlySet<string>, pathOf: MediaPath) {
    this.notes = notes;
    this.pathOf = pathOf;
  }

  blocks(blocks: readonly Block[]): BlockContent[] {
    return blocks.flatMap((block) => this.block(block));
  }

  private block(block: Block): BlockContent[] {
    switch (block.type) {
      case "paragraph":
        return this.paragraph(block.content, "hard");
      case "verse": {
        const children = this.paragraph(block.content, "soft");
        return children.length > 0 ? [container("verse", children)] : [];
      }
      case "heading":
        return [{ type: "heading", depth: block.level, children: this.inlines(block.content, "tag") }];
      case "code":
        return [{ type: "code", lang: block.language ?? null, value: block.text }];
      case "sceneBreak":
        return [{ type: "thematicBreak" }];
      case "quote":
        return [{ type: "blockquote", children: this.blocks(block.blocks) }];
      case "list":
        return [
          {
            type: "list",
            ordered: block.ordered,
            start: block.ordered ? (block.start ?? 1) : null,
            spread: false,
            children: block.items.map((item) => {
              const children = this.blocks(item);
              return { type: "listItem", spread: children.length > 1, children };
            }),
          },
        ];
      case "callout":
        return [container(block.kind, this.blocks(block.blocks), { label: oneLine(block.title) })];
      case "table":
        return [
          {
            type: "table",
            children: [block.header, ...block.rows].map((row) => ({
              type: "tableRow",
              children: row.map((cell) => ({ type: "tableCell", children: this.inlines(cell, "tag") })),
            })),
          },
        ];
      case "media":
        return [this.media(block.media)];
      case "gallery":
        return [
          container(
            "gallery",
            block.items.map((item) => this.media(item)),
          ),
        ];
      case "unknown":
        return [
          {
            type: "code",
            lang: "unknown-block",
            value: JSON.stringify({ originalType: block.originalType, raw: block.raw }),
          },
        ];
    }
  }

  private media(media: Media): BlockContent {
    const { alt, caption, credit, spoiler, placement = "column" } = media;
    const text = media.kind === "image" ? oneLine(media.text) : "";
    const image: Paragraph = {
      type: "paragraph",
      children: [
        {
          type: "image",
          url: encodeURI(this.pathOf(media)),
          alt: oneLine(alt),
          title: oneLine(caption) || null,
        },
      ],
    };
    const attributes = {
      ...(oneLine(credit) ? { credit: oneLine(credit) } : {}),
      ...(text ? { text } : {}),
      ...(spoiler ? { spoiler: "" } : {}),
    };
    const isPlain = placement === "column" && Object.keys(attributes).length === 0;
    if (isPlain) return image;
    return container(placement === "column" ? "media" : placement, [image], { attributes });
  }

  private paragraph(content: readonly Inline[], lines: Lines): BlockContent[] {
    const children = this.inlines(content, lines);
    return children.length > 0 ? [{ type: "paragraph", children }] : [];
  }

  private inlines(content: readonly Inline[], lines: Lines): PhrasingContent[] {
    const readable = content.filter((item) => item.type !== "footnoteRef" || this.notes.has(item.footnoteId));
    while (readable[0]?.type === "break") readable.shift();
    while (readable.at(-1)?.type === "break") readable.pop();
    return this.marked(readable, lines, markOrder);
  }

  /** Writes together what shares a mark, so that a sentence in italics is opened and closed once. */
  private marked(
    content: readonly Inline[],
    lines: Lines,
    [type, ...inner]: readonly Mark["type"][],
  ): PhrasingContent[] {
    if (type === undefined) return content.map((item, index) => this.inline(item, lines, content[index - 1]));
    const result: PhrasingContent[] = [];
    let index = 0;
    while (index < content.length) {
      const mark = markOf(content[index], type);
      let end = index + 1;
      while (end < content.length && isSame(this.markAt(content, end, type), mark)) end++;
      while (mark && content[end - 1]?.type === "break") end--;
      const run = content.slice(index, end);
      if (mark?.type === "code") {
        result.push({
          type: "inlineCode",
          value: run.map((item) => ("text" in item ? item.text : " ")).join(""),
        });
      } else {
        const children = this.marked(run, lines, inner);
        result.push(...(mark ? wrap(mark, children) : children));
      }
      index = end;
    }
    return result;
  }

  /** A break between two texts in bold does not end the bold. */
  private markAt(content: readonly Inline[], index: number, type: Mark["type"]): Mark | undefined {
    const item = content[index];
    if (item?.type !== "break" || type === "code") return markOf(item, type);
    const next = content.slice(index).find((other) => other.type !== "break");
    return markOf(next, type);
  }

  private inline(item: Inline, lines: Lines, previous: Inline | undefined): PhrasingContent {
    switch (item.type) {
      case "text":
        return literal(item.text.replace(/[\r\n]+/g, " "));
      case "footnoteRef":
        return { type: "footnoteReference", identifier: item.footnoteId, label: item.footnoteId };
      case "break":
        if (lines === "tag") return html("<br>");
        // Two line ends in a row would end the paragraph.
        return lines === "soft" && previous?.type === "text" ? literal("\n") : { type: "break" };
    }
  }
}

const markOf = (item: Inline | undefined, type: Mark["type"]): Mark | undefined =>
  item?.type === "text" ? item.marks?.find((mark) => mark.type === type) : undefined;

const isSame = (a: Mark | undefined, b: Mark | undefined) => JSON.stringify(a) === JSON.stringify(b);

function wrap(mark: Mark, children: PhrasingContent[]): PhrasingContent[] {
  switch (mark.type) {
    case "bold":
      return [{ type: "strong", children }];
    case "italic":
      return [{ type: "emphasis", children }];
    case "strike":
      return [{ type: "delete", children }];
    case "underline":
      return [html("<u>"), ...children, html("</u>")];
    case "superscript":
      return [html("<sup>"), ...children, html("</sup>")];
    case "language":
      return /^[a-z\d-]+$/i.test(mark.lang)
        ? [html(`<span lang="${mark.lang}">`), ...children, html("</span>")]
        : children;
    case "link":
      return [{ type: "link", url: mark.href, children } as PhrasingContent];
    case "code":
      return children;
  }
}

function container(
  name: string,
  children: BlockContent[],
  { label = "", attributes = {} }: { label?: string; attributes?: Record<string, string> } = {},
): ContainerDirective {
  const title: Paragraph = {
    type: "paragraph",
    data: { directiveLabel: true },
    children: [literal(label)],
  };
  return { type: "containerDirective", name, attributes, children: label ? [title, ...children] : children };
}
