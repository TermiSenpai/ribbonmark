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
  type Placement,
  type ReadingProfile,
  readingProfiles,
} from "@app/content";
import type { Code, Nodes, Paragraph, PhrasingContent, Root, RootContent } from "mdast";
import { type ContainerDirective, directiveFromMarkdown } from "mdast-util-directive";
import { directive } from "micromark-extension-directive";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { type Processor, unified } from "unified";
import { isGif, isRemote, mediaKind, workPath } from "./media-path.ts";
import { chapterOf } from "./split.ts";
import type { ImportWarning } from "./warnings.ts";

export type ParsedChapter = {
  title: string | null;
  /** Media sources are paths relative to the work folder. Block ids are temporary. */
  document: ContentDocument;
  warnings: ImportWarning[];
};

const COLON = 58;

/** The end of a line that the author did not mark as a break. */
type Line = Inline | { type: "lineEnd" };

/** Splits a conversation where a line starts with a name in bold. Other line ends are only spaces. */
function messages(content: Line[]): Inline[][] {
  const result: Inline[][] = [[]];
  content.forEach((inline, index) => {
    if (inline.type !== "break" && inline.type !== "lineEnd") {
      result.at(-1)!.push(inline);
      return;
    }
    const next = content[index + 1];
    const startsMessage = next?.type === "text" && next.marks?.some((mark) => mark.type === "bold");
    if (startsMessage) result.push([]);
    else result.at(-1)!.push(inline.type === "break" ? inline : { type: "text", text: " " });
  });
  return result.map(trim).filter((message) => message.length > 0);
}

/**
 * Raise it when the same file would give a different result than before,
 * so that works already in the library are read again.
 */
export const IMPORT_VERSION = 3;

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
  // The transforms turn into links the addresses that were escaped so as not to be one.
  const others = (data.fromMarkdownExtensions ?? []).flat().map(({ transforms: _, ...rest }) => rest);
  data.fromMarkdownExtensions = [...others, directiveFromMarkdown()];
}

const processor = unified().use(remarkParse).use(remarkGfm).use(containerDirectives);

export function parseChapter(source: string): ParsedChapter {
  const { text, tree, own } = parseTree(source);
  return withOwn(new ChapterBuilder(text).build(tree), own);
}

/** A whole work in one file: every heading of the first level opens a chapter. */
export function parseChapters(source: string): ParsedChapter[] {
  const { text, tree, own } = parseTree(source);
  const isTitle = (node: RootContent) => node.type === "heading" && node.depth === 1;
  if (tree.children.filter(isTitle).length < 2) return [withOwn(new ChapterBuilder(text).build(tree), own)];
  // The notes are usually at the end of the file, far from the chapter that calls them.
  const notes = tree.children.filter((node) => node.type === "footnoteDefinition");
  const parts: RootContent[][] = [];
  for (const node of tree.children) {
    if (node.type === "footnoteDefinition") continue;
    if (isTitle(node) || parts.length === 0) parts.push([]);
    parts.at(-1)!.push(node);
  }
  return parts.map((children) => {
    const parsed = new ChapterBuilder(text).build({ ...tree, children: [...children, ...notes] });
    const { blocks, footnotes } = parsed.document;
    return { ...parsed, document: chapterOf(null, blocks, footnotes).document };
  });
}

function parseTree(source: string) {
  const all = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const [head = "", profile] = OWN_DATA.exec(all) ?? [];
  const own = readingProfiles.find((name) => name === profile);
  const text = own ? all.slice(head.length) : all;
  return { text, tree: processor.parse(text) as Root, own };
}

/** The only thing that a chapter says of itself. Any other text between two lines belongs to the author. */
const OWN_DATA = /^---\nreadingProfile:[ \t]*["']?([a-z]+)["']?[ \t]*\n---(?:\n|$)/;

const withOwn = (chapter: ParsedChapter, readingProfile: ReadingProfile | undefined): ParsedChapter =>
  readingProfile ? { ...chapter, document: { ...chapter.document, readingProfile } } : chapter;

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
        return [{ id: this.id(), type: "heading", level, content: trim(this.inlines(node.children)) }];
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
          unknownBlock(this.id(), node) ?? {
            id: this.id(),
            type: "code",
            text: node.value,
            ...(node.lang ? { language: node.lang } : {}),
          },
        ];
      case "table": {
        const [header = [], ...rows] = node.children.map((row) =>
          row.children.map((cell) => trim(this.inlines(cell.children))),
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
    if (node.name === "media" || node.name === "wide" || node.name === "plate") {
      const { credit, spoiler, text } = node.attributes ?? {};
      const own = {
        ...(node.name === "media" ? {} : { placement: node.name as Placement }),
        ...(credit?.trim() ? { credit: credit.trim() } : {}),
        ...(spoiler != null && spoiler !== "false" ? { spoiler: true } : {}),
      };
      return children.flatMap((child) =>
        this.block(child).map((block) =>
          block.type === "media" ? { ...block, media: withText({ ...block.media, ...own }, text) } : block,
        ),
      );
    }
    if (node.name === "verse") {
      return children.flatMap((child) =>
        child.type === "paragraph"
          ? [{ id: this.id(), type: "verse", content: this.inlines(child.children, "break") } as const]
          : this.block(child),
      );
    }
    if (node.name === "chat") {
      const blocks = children.flatMap((child) =>
        child.type === "paragraph"
          ? this.paragraph(child, (nodes) => messages(this.lines(nodes, "lineEnd")))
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
  private paragraph(
    node: Paragraph,
    read = (nodes: PhrasingContent[]): Inline[][] => [trim(this.inlines(nodes))],
  ): Block[] {
    const result: Block[] = [];
    let run: PhrasingContent[] = [];
    const flush = () => {
      for (const content of read(run)) {
        if (content.length > 0) result.push({ id: this.id(), type: "paragraph", content });
      }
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

  private inlines(nodes: readonly PhrasingContent[], lineEnd: "space" | "break" = "space"): Inline[] {
    return this.lines(nodes, lineEnd) as Inline[];
  }

  private lines(
    nodes: readonly PhrasingContent[],
    lineEnd: "space" | "break" | "lineEnd",
    marks: Mark[] = [],
  ): Line[] {
    const result: Line[] = [];
    const push = (text: string, own: Mark[] = marks) => {
      const previous = result.at(-1);
      if (previous?.type === "text" && JSON.stringify(previous.marks ?? []) === JSON.stringify(own)) {
        previous.text += text;
      } else if (text) {
        result.push({ type: "text", text, ...(own.length > 0 ? { marks: own } : {}) });
      }
    };
    const nested = (children: readonly PhrasingContent[], mark?: Mark) => {
      for (const inline of this.lines(children, lineEnd, mark ? [...marks, mark] : marks)) {
        if (inline.type === "text") push(inline.text, inline.marks ?? []);
        else result.push(inline);
      }
    };

    for (let index = 0; index < nodes.length; index++) {
      const node = nodes[index]!;
      switch (node.type) {
        case "text": {
          const lines = node.value.split("\n");
          if (lineEnd === "space") push(lines.join(" "));
          else {
            lines.forEach((line, position) => {
              if (position > 0) result.push({ type: lineEnd });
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
        case "html": {
          if (/^<br\s*\/?>$/i.test(node.value)) {
            result.push({ type: "break" });
            break;
          }
          const tag = markTag(node.value);
          const end = tag ? closingTag(nodes, index, tag.name) : -1;
          if (tag && end !== -1) {
            nested(nodes.slice(index + 1, end), tag.mark);
            index = end;
          } else push(node.value);
          break;
        }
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

/** What Markdown has no sign for is written with the tag that HTML gives it. */
function markTag(source: string): { name: string; mark: Mark } | null {
  const [, name = "", lang] = /^<(u|sup|span)(?:\s+lang="([a-z\d-]+)")?\s*>$/i.exec(source) ?? [];
  if (name === "u") return { name, mark: { type: "underline" } };
  if (name === "sup") return { name, mark: { type: "superscript" } };
  return name === "span" && lang ? { name, mark: { type: "language", lang } } : null;
}

function closingTag(nodes: readonly PhrasingContent[], start: number, name: string): number {
  let depth = 0;
  for (let index = start; index < nodes.length; index++) {
    const node = nodes[index]!;
    if (node.type !== "html") continue;
    if (node.value === `</${name}>`) depth--;
    else if (new RegExp(`^<${name}[\\s>]`).test(node.value)) depth++;
    if (depth === 0) return index;
  }
  return -1;
}

/** A block of a newer version, exported by an app that did not know it either. */
function unknownBlock(id: string, { lang, value }: Code): Block | null {
  if (lang !== "unknown-block") return null;
  try {
    const { originalType, raw } = JSON.parse(value) as { originalType?: unknown; raw?: unknown };
    return typeof originalType === "string" ? { id, type: "unknown", originalType, raw } : null;
  } catch {
    return null;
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

/** Only a picture has something written in it. */
const withText = (media: Media, text: string | null | undefined): Media =>
  media.kind === "image" && text?.trim() ? { ...media, text: text.trim() } : media;
