import {
  type Block,
  blockText,
  type CalloutKind,
  CONTENT_VERSION,
  type ContentDocument,
  calloutKinds,
  type Footnote,
  type Inline,
  type Mark,
  type Media,
} from "@app/content";
import type { Nodes, Paragraph, PhrasingContent, Root, RootContent } from "mdast";
import { type ContainerDirective, directiveFromMarkdown } from "mdast-util-directive";
import { directive } from "micromark-extension-directive";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { type Processor, unified } from "unified";
import { isGif, isRemote, mediaKind, workPath } from "./media-path.ts";
import type { ImportWarning } from "./warnings.ts";

export type ParsedChapter = {
  title: string | null;
  /** Media sources are paths relative to the work folder. Block ids are temporary. */
  document: ContentDocument;
  warnings: ImportWarning[];
};

const COLON = 58;

/** Splits a conversation where a line starts with a name in bold. Other line breaks are only spaces. */
function messages(content: Inline[]): Inline[][] {
  const result: Inline[][] = [[]];
  content.forEach((inline, index) => {
    if (inline.type !== "break") {
      result.at(-1)!.push(inline);
      return;
    }
    const next = content[index + 1];
    const startsMessage = next?.type === "text" && next.marks?.some((mark) => mark.type === "bold");
    if (startsMessage) result.push([]);
    else result.at(-1)!.push({ type: "text", text: " " });
  });
  return result.filter((message) => message.length > 0);
}

/**
 * Raise it when the same file would give a different result than before,
 * so that works already in the library are read again.
 */
export const IMPORT_VERSION = 1;

/** Who tells the chapter, when its text opens with a heading such as "POV: Name". */
export function narratorOf({ blocks }: ContentDocument): string | null {
  const [first] = blocks;
  if (first?.type !== "heading") return null;
  return /^POV:\s*(\S.*)$/i.exec(blockText(first).trim())?.[1] ?? null;
}

/**
 * Only `:::name` blocks. The inline (`:name`) and one-line (`::name`) forms of the same extension
 * would swallow ordinary text such as "10:30" or "Dijo:no".
 */
function containerDirectives(this: Processor) {
  const syntax = directive();
  const flow = syntax.flow?.[COLON];
  const container = Array.isArray(flow) ? flow[0] : flow;
  if (!container) throw new Error("The directive extension no longer exposes container blocks");
  const data = this.data();
  data.micromarkExtensions = [...(data.micromarkExtensions ?? []), { flow: { [COLON]: container } }];
  data.fromMarkdownExtensions = [...(data.fromMarkdownExtensions ?? []), directiveFromMarkdown()];
}

const processor = unified().use(remarkParse).use(remarkGfm).use(containerDirectives);

export function parseChapter(source: string): ParsedChapter {
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const tree = processor.parse(text) as Root;
  return new ChapterBuilder(text).build(tree);
}

class ChapterBuilder {
  private readonly warnings: ImportWarning[] = [];
  private readonly footnotes: Footnote[] = [];
  private readonly source: string;
  private nextId = 0;

  constructor(source: string) {
    this.source = source;
  }

  build(tree: Root): ParsedChapter {
    const [first, ...rest] = tree.children;
    let title: string | null = null;
    let body: RootContent[] = tree.children;
    if (first?.type === "heading" && first.depth === 1) {
      title = plainText(first.children) || null;
      body = rest;
    }
    if (title === null) this.warnings.push({ code: "chapter.missingTitle" });
    const blocks = this.blocks(body);
    if (blocks.length === 0) this.warnings.push({ code: "chapter.empty" });
    return {
      title,
      document: { version: CONTENT_VERSION, blocks, footnotes: this.footnotes },
      warnings: this.warnings,
    };
  }

  private id() {
    return `t${this.nextId++}`;
  }

  private blocks(nodes: readonly Nodes[]): Block[] {
    return nodes.flatMap((node) => this.block(node));
  }

  private block(node: Nodes): Block[] {
    switch (node.type) {
      case "paragraph":
        return this.paragraph(node);
      case "heading": {
        const level = Math.min(Math.max(node.depth, 2), 4) as 2 | 3 | 4;
        return [{ id: this.id(), type: "heading", level, content: this.inlines(node.children) }];
      }
      case "thematicBreak":
        return [{ id: this.id(), type: "sceneBreak" }];
      case "blockquote":
        return [{ id: this.id(), type: "quote", blocks: this.blocks(node.children) }];
      case "list":
        return [
          {
            id: this.id(),
            type: "list",
            ordered: node.ordered ?? false,
            ...(node.ordered && node.start != null && node.start !== 1 ? { start: node.start } : {}),
            items: node.children.map((item) => this.blocks(item.children)),
          },
        ];
      case "code":
        return [
          { id: this.id(), type: "code", text: node.value, ...(node.lang ? { language: node.lang } : {}) },
        ];
      case "table": {
        const [header = [], ...rows] = node.children.map((row) =>
          row.children.map((cell) => this.inlines(cell.children)),
        );
        return [{ id: this.id(), type: "table", header, rows }];
      }
      case "html":
        return [{ id: this.id(), type: "paragraph", content: [{ type: "text", text: node.value }] }];
      case "containerDirective":
        return this.container(node);
      case "footnoteDefinition":
        this.footnotes.push({ id: node.identifier, blocks: this.blocks(node.children) });
        return [];
      default:
        return [];
    }
  }

  private container(node: ContainerDirective): Block[] {
    const [first, ...rest] = node.children;
    const isLabel = first?.type === "paragraph" && first.data?.directiveLabel === true;
    const children = isLabel ? rest : node.children;

    if (node.name === "gallery") {
      const items = children.flatMap((child) =>
        this.block(child).flatMap((block) => (block.type === "media" ? [block.media] : [])),
      );
      return items.length > 0 ? [{ id: this.id(), type: "gallery", items }] : [];
    }
    if (node.name === "wide" || node.name === "plate") {
      const placement = node.name;
      return children.flatMap((child) =>
        this.block(child).map((block) =>
          block.type === "media" ? { ...block, media: { ...block.media, placement } } : block,
        ),
      );
    }
    if (node.name === "verse") {
      return children.flatMap((child) =>
        child.type === "paragraph"
          ? [{ id: this.id(), type: "verse", content: this.inlines(child.children, true) } as const]
          : this.block(child),
      );
    }
    if (node.name === "chat") {
      const blocks = children.flatMap((child) =>
        child.type === "paragraph"
          ? messages(this.inlines(child.children, true)).map(
              (content) => ({ id: this.id(), type: "paragraph", content }) as const,
            )
          : this.block(child),
      );
      const title = isLabel ? { title: plainText(first.children) } : {};
      return [{ id: this.id(), type: "callout", kind: "chat", ...title, blocks }];
    }
    const kind = calloutKinds.find((known): known is CalloutKind => known === node.name);
    if (!kind) {
      this.warnings.push({ code: "chapter.unknownBlock", detail: node.name });
      return this.blocks(node.children);
    }
    return [
      {
        id: this.id(),
        type: "callout",
        kind,
        ...(isLabel ? { title: plainText(first.children) } : {}),
        blocks: this.blocks(children),
      },
    ];
  }

  /** Images are blocks of their own, so one inside a paragraph splits it. */
  private paragraph(node: Paragraph): Block[] {
    const result: Block[] = [];
    let run: PhrasingContent[] = [];
    const flush = () => {
      const content = trim(this.inlines(run));
      if (content.length > 0) result.push({ id: this.id(), type: "paragraph", content });
      run = [];
    };
    for (const child of node.children) {
      if (child.type !== "image") {
        run.push(child);
        continue;
      }
      flush();
      const media = this.media(child.url, child.alt ?? "", child.title ?? undefined);
      if (media) result.push({ id: this.id(), type: "media", media });
    }
    flush();
    return result;
  }

  private media(url: string, alt: string, caption: string | undefined): Media | null {
    if (isRemote(url)) {
      this.warnings.push({ code: "media.remote", detail: url });
      return null;
    }
    const src = workPath(url);
    if (!src) {
      this.warnings.push({ code: "media.outsideWork", detail: url });
      return null;
    }
    const kind = mediaKind(src);
    if (!kind) {
      this.warnings.push({ code: "media.unknownType", detail: src });
      return null;
    }
    if (!alt.trim()) this.warnings.push({ code: "media.missingDescription", detail: src });
    return {
      kind,
      src,
      alt,
      ...(caption ? { caption } : {}),
      ...(kind === "image" && isGif(src) ? { animated: true } : {}),
    };
  }

  private inlines(nodes: readonly PhrasingContent[], keepLines = false, marks: Mark[] = []): Inline[] {
    const result: Inline[] = [];
    const push = (text: string, own: Mark[] = marks) => {
      const previous = result.at(-1);
      if (previous?.type === "text" && JSON.stringify(previous.marks ?? []) === JSON.stringify(own)) {
        previous.text += text;
      } else if (text) {
        result.push({ type: "text", text, ...(own.length > 0 ? { marks: own } : {}) });
      }
    };
    const nested = (children: readonly PhrasingContent[], mark?: Mark) => {
      for (const inline of this.inlines(children, keepLines, mark ? [...marks, mark] : marks)) {
        if (inline.type === "text") push(inline.text, inline.marks ?? []);
        else result.push(inline);
      }
    };

    for (const node of nodes) {
      switch (node.type) {
        case "text": {
          const lines = node.value.split("\n");
          if (!keepLines) push(lines.join(" "));
          else {
            lines.forEach((line, index) => {
              if (index > 0) result.push({ type: "break" });
              push(line);
            });
          }
          break;
        }
        case "strong":
          nested(node.children, { type: "bold" });
          break;
        case "emphasis":
          nested(node.children, { type: "italic" });
          break;
        case "delete":
          nested(node.children, { type: "strike" });
          break;
        case "inlineCode":
          push(node.value, [...marks, { type: "code" }]);
          break;
        case "link":
          nested(node.children, isSafeLink(node.url) ? { type: "link", href: node.url } : undefined);
          break;
        case "break":
          result.push({ type: "break" });
          break;
        case "footnoteReference":
          result.push({ type: "footnoteRef", footnoteId: node.identifier });
          break;
        case "html":
          push(node.value);
          break;
        case "image":
          push(node.alt ?? "");
          break;
        default:
          // References without a definition keep exactly what the author wrote.
          push(this.source.slice(node.position?.start.offset, node.position?.end.offset));
      }
    }
    return result;
  }
}

const isSafeLink = (url: string) => /^(?:https?:|mailto:)/i.test(url);

function plainText(nodes: readonly PhrasingContent[]): string {
  return nodes
    .map((node) => ("value" in node ? node.value : "children" in node ? plainText(node.children) : ""))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function trim(content: Inline[]): Inline[] {
  const result = content.map((inline) => ({ ...inline }));
  while (result[0]?.type === "break") result.shift();
  while (result.at(-1)?.type === "break") result.pop();
  const first = result[0];
  if (first?.type === "text") first.text = first.text.trimStart();
  const last = result.at(-1);
  if (last?.type === "text") last.text = last.text.trimEnd();
  return result.filter((inline) => inline.type !== "text" || inline.text !== "");
}
