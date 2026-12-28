import {
  type Block,
  type CalloutKind,
  calloutKinds,
  type Footnote,
  type Inline,
  type Mark,
  type Media,
  type Placement,
} from "@app/content";
import { type ChildNode, type Element, isTag, isText } from "domhandler";
import { isGif, isRemote, linkedPath, mediaKind } from "../media-path.ts";
import type { ImportWarning } from "../warnings.ts";
import type { Note, Notes } from "./notes.ts";
import { folded, isBlockTag, type Page, textOf } from "./page.ts";
import type { StyleSheet, TextStyle } from "./styles.ts";

const MAX_NESTING = 12;
const MAX_COLUMNS = 40;

const ignored = new Set(
  "head script style template title meta link input button select textarea canvas param source track rp nav-list".split(
    " ",
  ),
);
const embedded = new Set(["iframe", "object", "embed", "applet"]);
const tagStyles: Record<string, TextStyle> = {
  b: { bold: true },
  strong: { bold: true },
  i: { italic: true },
  em: { italic: true },
  cite: { italic: true },
  dfn: { italic: true },
  var: { italic: true },
  u: { underline: true },
  ins: { underline: true },
  s: { strike: true },
  strike: { strike: true },
  del: { strike: true },
  sup: { superscript: true },
};
const styleMarks = [
  ["italic", "italic"],
  ["bold", "bold"],
  ["underline", "underline"],
  ["strike", "strike"],
  ["superscript", "superscript"],
] as const;
const codeTags = new Set(["code", "kbd", "samp", "tt"]);

/** Three signs or more, or one that is only used for this. */
export const isSceneBreak = (text: string) =>
  /^(?:[*⁂•·~#◆◇■□●○✦✧❦❧☙※=_+–—-]\s*){3,40}$/u.test(text) || /^[*⁂#◆◇✦✧❦❧☙※~]$/u.test(text);

export type HtmlFiles = {
  has(path: string): boolean;
  /** Keeps a file that came written inside the page. Gives its path. */
  embed(extension: string, data: Buffer): string;
};

export type ReadPage = {
  blocks: Block[];
  /** Where each of the wanted ids is: the block that comes after it. */
  anchors: Map<string, number>;
};

/** Turns pages into blocks. What a page cannot say about its text is left out. */
export class HtmlReader {
  readonly footnotes: Footnote[] = [];
  readonly warnings: ImportWarning[] = [];
  private readonly files: HtmlFiles;
  private readonly styles: StyleSheet;
  private readonly notes: Notes;
  private readonly language: string;
  private readonly writtenNotes = new Set<string>();
  private page!: Page;
  private wanted: ReadonlySet<string> = new Set();
  private top: Block[] = [];
  private anchors = new Map<string, number>();
  private blanks = new Set<Block>();
  private nesting = 0;
  private nextId = 0;

  constructor(options: { files: HtmlFiles; styles: StyleSheet; notes: Notes; language: string }) {
    this.files = options.files;
    this.styles = options.styles;
    this.notes = options.notes;
    this.language = baseLanguage(options.language);
  }

  read(page: Page, wanted: ReadonlySet<string> = new Set()): ReadPage {
    this.page = page;
    this.wanted = wanted;
    this.top = [];
    this.anchors = new Map();
    this.blanks = new Set();
    this.flow(page.root.children, this.top, []);
    return this.withoutBlanks();
  }

  private id() {
    return `h${this.nextId++}`;
  }

  private withoutBlanks(): ReadPage {
    const { blocks, places } = settleBreaks(this.top, this.blanks);
    const anchors = new Map(
      [...this.anchors].map(([id, place]) => [id, Math.min(places[place] ?? blocks.length, blocks.length)]),
    );
    return { blocks, anchors };
  }

  private flow(nodes: readonly ChildNode[], out: Block[], marks: Mark[]) {
    let run: Inline[] = [];
    const flush = () => {
      for (const content of paragraphs(run)) out.push({ id: this.id(), type: "paragraph", content });
      run = [];
    };
    for (const node of nodes) {
      if (isText(node)) {
        run.push(textInline(node.data, marks));
        continue;
      }
      if (!isTag(node) || this.isLeftOut(node)) continue;
      if (isBlockTag(node.name) || this.page.hasBlocks(node)) {
        const initial = initialLetter(node);
        if (initial) {
          run.push(textInline(initial, marks));
          continue;
        }
        flush();
        this.markAnchors(node, out);
        this.block(node, out, marks);
      } else {
        this.markAnchors(node, out);
        this.inline(node, run, marks);
      }
    }
    flush();
  }

  private isLeftOut(element: Element): boolean {
    if (ignored.has(element.name) || this.notes.isBody(element)) return true;
    if (embedded.has(element.name)) {
      const { src, data } = element.attribs;
      this.warnings.push({ code: "html.embedded", detail: (src ?? data ?? element.name).slice(0, 200) });
      return true;
    }
    const type = `${element.attribs["epub:type"] ?? ""} ${element.attribs.role ?? ""}`;
    if (/\b(?:doc-)?(?:foot|end|rear)notes\b/.test(type) && this.notes.isEmptied(this.page)) return true;
    return this.styles.of(element).hidden === true || element.attribs.hidden !== undefined;
  }

  private markAnchors(element: Element, out: Block[]) {
    if (out !== this.top || this.wanted.size === 0) return;
    const inside = this.page.hasBlocks(element) ? [element] : elementsIn(element);
    for (const { attribs } of inside) {
      for (const id of [attribs.id, attribs.name]) {
        if (id && this.wanted.has(id) && !this.anchors.has(id)) this.anchors.set(id, out.length);
      }
    }
  }

  private block(element: Element, out: Block[], marks: Mark[]) {
    const { name, attribs, children } = element;
    const inner = this.marksOf(element, marks);
    if (attribs["data-block"] && this.ownBlock(element, out)) return;

    if (/^h[1-6]$/.test(name)) {
      const level = Math.min(Math.max(Number(name[1]), 2), 4) as 2 | 3 | 4;
      // The style of a heading is its own, not something that the author marked.
      const { content, media } = this.line(element, marks);
      if (content.length > 0) out.push({ id: this.id(), type: "heading", level, content });
      out.push(...media);
      return;
    }
    switch (name) {
      case "hr":
        out.push({ id: this.id(), type: "sceneBreak" });
        return;
      case "p": {
        if (!this.page.hasBlocks(element) && isSceneBreak(folded(textOf(element)))) {
          out.push({ id: this.id(), type: "sceneBreak" });
          return;
        }
        const before = out.length;
        this.flow(children, out, inner);
        if (out.length > before || out !== this.top) return;
        const blank: Block = { id: this.id(), type: "sceneBreak" };
        this.blanks.add(blank);
        out.push(blank);
        return;
      }
      case "blockquote": {
        const blocks = this.nested(children, inner, out);
        if (blocks.length > 0) out.push({ id: this.id(), type: "quote", blocks });
        return;
      }
      case "details": {
        const summary = children.find((child) => isTag(child) && child.name === "summary");
        const rest = children.filter((child) => child !== summary);
        const title = summary ? folded(textOf(summary)) : "";
        this.callout("details", title, this.nested(rest, inner, out), out);
        return;
      }
      case "ul":
      case "ol":
      case "menu":
      case "dir":
        this.list(element, out, inner);
        return;
      case "dt":
        this.flow(children, out, withMark(inner, { type: "bold" }));
        return;
      case "pre": {
        const text = textOf(element).replace(/^\n/, "").trimEnd();
        if (text.trim()) out.push({ id: this.id(), type: "code", text });
        return;
      }
      case "table":
        this.table(element, out, inner);
        return;
      case "figure":
        this.figure(element, out, inner);
        return;
      case "img":
      case "image":
      case "picture":
      case "video":
      case "audio": {
        const media = this.media(element);
        if (media) out.push({ id: this.id(), type: "media", media });
        return;
      }
      default:
        this.flow(children, out, inner);
    }
  }

  /** Everything in one line of text, for what cannot have paragraphs. */
  private line(element: Element, marks: Mark[]): { content: Inline[]; media: Block[] } {
    if (!this.page.hasBlocks(element))
      return { content: trimmed(this.inlines(element.children, marks)), media: [] };
    const parts: Block[] = [];
    this.flow(element.children, parts, marks);
    const content = parts
      .flatMap((part) => ("content" in part ? [part.content] : []))
      .flatMap((own, index): Inline[] => (index > 0 ? [{ type: "break" }, ...own] : own));
    return { content, media: parts.filter((part) => part.type === "media" || part.type === "gallery") };
  }

  /** Blocks for a container. Too deep, they go on in the one they were in. */
  private nested(children: readonly ChildNode[], marks: Mark[], out: Block[]): Block[] {
    if (this.nesting >= MAX_NESTING) {
      this.flow(children, out, marks);
      return [];
    }
    this.nesting++;
    const blocks: Block[] = [];
    this.flow(children, blocks, marks);
    this.nesting--;
    return blocks;
  }

  /** What only this app has, in the pages that it exports. */
  private ownBlock(element: Element, out: Block[]): boolean {
    const { attribs, children } = element;
    const name = attribs["data-block"];
    if (name === "verse") {
      const content = trimmed(this.inlines(children, []), "breaks");
      if (content.length > 0) out.push({ id: this.id(), type: "verse", content });
      return true;
    }
    if (name === "paragraph") {
      const content = trimmed(this.inlines(children, []));
      if (content.length > 0) out.push({ id: this.id(), type: "paragraph", content });
      return true;
    }
    if (name === "unknown") {
      try {
        const raw: unknown = JSON.parse(attribs["data-raw"] ?? "");
        out.push({ id: this.id(), type: "unknown", originalType: attribs["data-type"] ?? "", raw });
      } catch {
        return false;
      }
      return true;
    }
    if (name === "code") {
      const language = attribs["data-language"];
      const text = textOf(element).replace(/^\n/, "");
      out.push({ id: this.id(), type: "code", text, ...(language ? { language } : {}) });
      return true;
    }
    const kind = calloutKinds.find((known): known is CalloutKind => known === name);
    if (!kind) return false;
    const title = children.find((child) => isTag(child) && child.attribs["data-title"] !== undefined);
    const rest = children.filter((child) => child !== title);
    this.callout(kind, title ? folded(textOf(title)) : "", this.nested(rest, [], out), out);
    return true;
  }

  private callout(kind: CalloutKind, title: string, blocks: Block[], out: Block[]) {
    if (blocks.length === 0 && !title) return;
    out.push({ id: this.id(), type: "callout", kind, ...(title ? { title } : {}), blocks });
  }

  private list(element: Element, out: Block[], marks: Mark[]) {
    if (this.nesting >= MAX_NESTING) {
      this.flow(element.children, out, marks);
      return;
    }
    const items: Block[][] = [];
    for (const child of element.children) {
      if (!isTag(child) || this.isLeftOut(child)) continue;
      const blocks = this.nested([child], marks, out);
      // A list right inside another one belongs to the item before it.
      if (child.name === "li" || items.length === 0) items.push(blocks);
      else items.at(-1)!.push(...blocks);
    }
    const start = Number(element.attribs.start ?? 1);
    const ordered = element.name === "ol";
    const filled = items.filter((item) => item.length > 0);
    if (filled.length === 0) return;
    out.push({
      id: this.id(),
      type: "list",
      ordered,
      ...(ordered && Number.isSafeInteger(start) && start >= 0 && start !== 1 ? { start } : {}),
      items: filled,
    });
  }

  private table(element: Element, out: Block[], marks: Mark[]) {
    const rows = rowsOf(element);
    const cells = rows.map((row) =>
      row.children.filter((cell): cell is Element => isTag(cell) && /^t[dh]$/.test(cell.name)),
    );
    const isOwn = element.attribs["data-block"] === "table";
    const isGrid =
      (isOwn || cells.some((row) => row.length > 1)) &&
      cells.every((row) =>
        row.every((cell) => !/^(?:table|img|image|video|audio|ul|ol|figure|svg)$/m.test(namesIn(cell))),
      );
    if (!isGrid) {
      this.flow(element.children, out, marks);
      return;
    }
    const grid = cells
      .map((row) =>
        row
          .flatMap((cell): Inline[][] => {
            const { content } = this.line(cell, []);
            const span = Math.min(Math.max(Number(cell.attribs.colspan) || 1, 1), MAX_COLUMNS);
            return [content, ...Array.from({ length: span - 1 }, () => [])];
          })
          .slice(0, MAX_COLUMNS),
      )
      .filter((row) => row.length > 0);
    const columns = Math.max(...grid.map((row) => row.length));
    const [header = [], ...body] = grid.map((row) => [
      ...row,
      ...Array.from({ length: columns - row.length }, (): Inline[] => []),
    ]);
    out.push({ id: this.id(), type: "table", header, rows: body });
  }

  private figure(element: Element, out: Block[], marks: Mark[]) {
    const inside = elementsIn(element);
    const captions = inside.filter(({ name }) => name === "figcaption");
    const own = captions.find((caption) => caption.parent === element);
    const caption = own ? folded(textOf(own)) : "";
    const isGallery = element.attribs["data-block"] === "gallery";
    const parts: Block[] = [];
    this.flow(
      element.children.filter((child) => child !== own),
      parts,
      marks,
    );
    const media = parts.flatMap((part) =>
      part.type === "media" ? [part.media] : part.type === "gallery" ? part.items : [],
    );
    if (media.length !== parts.length || media.length === 0) {
      out.push(...parts);
      if (caption) out.push({ id: this.id(), type: "paragraph", content: [{ type: "text", text: caption }] });
      return;
    }
    if (media.length === 1 && !isGallery) {
      const [only] = media as [Media];
      const { "data-credit": credit, "data-spoiler": spoiler, "data-placement": placement } = element.attribs;
      const written = folded(element.attribs["data-written"] ?? "");
      out.push({
        id: this.id(),
        type: "media",
        media: {
          ...only,
          ...(caption ? { caption } : {}),
          ...(credit ? { credit } : {}),
          ...(written && only.kind === "image" ? { text: written } : {}),
          ...(spoiler !== undefined ? { spoiler: true } : {}),
          ...(placement === "wide" || placement === "plate" ? { placement: placement as Placement } : {}),
        },
      });
      return;
    }
    out.push({ id: this.id(), type: "gallery", items: media });
    if (caption) out.push({ id: this.id(), type: "paragraph", content: [{ type: "text", text: caption }] });
  }

  private media(element: Element): Media | null {
    const { name, attribs } = element;
    if (name === "picture") {
      const image = elementsIn(element).find((child) => child.name === "img");
      return image ? this.media(image) : null;
    }
    const alt = folded(attribs.alt ?? attribs["aria-label"] ?? "");
    if (name === "img" || name === "image") {
      const src = this.file(attribs.src ?? attribs.href ?? attribs["xlink:href"] ?? "");
      if (!src || mediaKind(src) !== "image") return null;
      return { kind: "image", src, alt, ...(isGif(src) ? { animated: true } : {}) };
    }
    const kind = name as "video" | "audio";
    const inside = elementsIn(element);
    const sources = [
      attribs.src,
      ...inside.filter((child) => child.name === "source").map((child) => child.attribs.src),
    ];
    const candidates = sources.filter((source) => source !== undefined);
    const known = candidates.find((source) => {
      const path = isRemote(source) ? null : linkedPath(this.page.path, source);
      return path !== null && this.files.has(path) && mediaKind(path) !== undefined;
    });
    const src = this.file(known ?? candidates[0] ?? "");
    if (!src) return null;
    if (kind === "audio") return { kind, src, alt };
    const track = inside.find((child) => child.name === "track" && child.attribs.kind !== "chapters");
    const poster = attribs.poster ? this.file(attribs.poster) : null;
    const captions = track?.attribs.src ? linkedPath(this.page.path, track.attribs.src) : null;
    return {
      kind,
      src,
      alt,
      ...(poster ? { poster } : {}),
      ...(captions?.endsWith(".vtt") && this.files.has(captions) ? { captions } : {}),
    };
  }

  /** Path of a file that can be shown, or null with a warning. */
  private file(url: string): string | null {
    if (!url.trim()) return null;
    const warn = (code: ImportWarning["code"], detail: string) => {
      this.warnings.push({ code, detail: detail.slice(0, 200) });
      return null;
    };
    const data = /^data:([\w/+.-]*)([^,]*),/i.exec(url);
    if (data) {
      const extension = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" }[
        data[1]!.toLowerCase()
      ];
      if (!extension || !/;base64/i.test(data[2]!)) return warn("media.unknownType", `data:${data[1]}`);
      return this.files.embed(extension, Buffer.from(url.slice(data[0].length), "base64"));
    }
    if (isRemote(url)) return warn("media.remote", url);
    const path = linkedPath(this.page.path, url);
    if (!path) return warn("media.outsideWork", url);
    if (!mediaKind(path)) return warn("media.unknownType", path);
    return this.files.has(path) ? path : warn("media.notFound", path);
  }

  private marksOf(element: Element, marks: Mark[]): Mark[] {
    const { name, attribs } = element;
    let result = marks;
    const language = attribs.lang ?? attribs["xml:lang"];
    if (language && /^[a-z\d-]{2,35}$/i.test(language)) {
      result = result.filter((mark) => mark.type !== "language");
      if (baseLanguage(language) !== this.language)
        result = [...result, { type: "language", lang: language }];
    }
    const style = { ...tagStyles[name], ...this.styles.of(element) };
    for (const [property, type] of styleMarks) {
      const value = style[property];
      if (value === true) result = withMark(result, { type });
      else if (value === false && (property === "italic" || property === "bold")) {
        result = result.filter((mark) => mark.type !== type);
      }
    }
    if (codeTags.has(name)) result = withMark(result, { type: "code" });
    if (name === "a" && /^(?:https?:|mailto:)/i.test(attribs.href ?? "")) {
      result = withMark(result, { type: "link", href: attribs.href! });
    }
    return result;
  }

  private inlines(nodes: readonly ChildNode[], marks: Mark[]): Inline[] {
    const run: Inline[] = [];
    for (const node of nodes) {
      if (isText(node)) run.push(textInline(node.data, marks));
      else if (isTag(node) && !this.isLeftOut(node)) this.inline(node, run, marks);
    }
    return run;
  }

  private inline(element: Element, run: Inline[], marks: Mark[]) {
    if (element.name === "br") {
      run.push({ type: "break" });
      return;
    }
    if (element.name === "rt") {
      run.push(
        textInline(
          `(${folded(textOf(element)) || [...element.children].map((child) => ("data" in child ? child.data : "")).join("")})`,
          marks,
        ),
      );
      return;
    }
    if (element.name === "a") {
      if (this.notes.isReturn(element)) return;
      const note = this.notes.calledBy(element);
      if (note) {
        this.write(note);
        run.push({ type: "footnoteRef", footnoteId: note.id });
        return;
      }
    }
    run.push(...this.inlines(element.children, this.marksOf(element, marks)));
  }

  private write(note: Note) {
    if (this.writtenNotes.has(note.id)) return;
    this.writtenNotes.add(note.id);
    const footnote: Footnote = { id: note.id, blocks: [] };
    this.footnotes.push(footnote);
    const [page, nesting] = [this.page, this.nesting];
    this.page = note.page;
    this.flow(note.element.children, footnote.blocks, []);
    this.page = page;
    this.nesting = nesting;
    if (note.element.attribs["data-block"]) return;
    const [first] = footnote.blocks;
    if (first?.type !== "paragraph") return;
    const [opening] = first.content;
    if (opening?.type !== "text") return;
    const label = note.label.replace(/[[\]()]/g, "").replace(/[*]/g, "\\*");
    opening.text = opening.text.replace(
      new RegExp(`^\\s*[[(]?(?:${label}(?=[\\s.:)\\]]))?[\\])]?[.:]?\\s+`, "i"),
      "",
    );
    first.content = trimmed(first.content);
  }
}

/**
 * Where there is little space between paragraphs, an empty one changes the scene. Many of them are only
 * the way in which that text separates its paragraphs. Tells also the new place of each block.
 */
export function settleBreaks(all: readonly Block[], blanks: ReadonlySet<Block>) {
  const isBreak = blanks.size > 0 && blanks.size * 8 <= all.length;
  const blocks: Block[] = [];
  const places: number[] = [];
  for (const block of all) {
    places.push(blocks.length);
    const isRepeated = block.type === "sceneBreak" && (blocks.at(-1)?.type ?? "sceneBreak") === "sceneBreak";
    if (isRepeated || (blanks.has(block) && !isBreak)) continue;
    blocks.push(block);
  }
  while (blocks.at(-1)?.type === "sceneBreak") blocks.pop();
  return { blocks, places };
}

const baseLanguage = (language: string) => language.toLowerCase().split("-")[0]!;

const withMark = (marks: Mark[], mark: Mark): Mark[] =>
  marks.some((own) => own.type === mark.type) ? marks : [...marks, mark];

const textInline = (data: string, marks: Mark[]): Inline => ({
  type: "text",
  text: data.replace(/[ \t\r\n\f]+/g, " "),
  ...(marks.length > 0 ? { marks } : {}),
});

function elementsIn(element: Element): Element[] {
  const result: Element[] = [];
  const visit = (current: Element) => {
    result.push(current);
    for (const child of current.children) if (isTag(child)) visit(child);
  };
  visit(element);
  return result;
}

const namesIn = (element: Element) =>
  elementsIn(element)
    .map(({ name }) => name)
    .join("\n");

/** A picture of one letter, at the start of a chapter, is part of the text. */
function initialLetter({ name, attribs, parent }: Element): string | null {
  const alt = attribs.alt?.trim() ?? "";
  if (name !== "img" || !/^[¡¿«“"]?\p{Lu}$/u.test(alt)) return null;
  const isInText = parent && !("name" in parent && parent.name === "figure");
  return isInText && textOf(parent).trim().length > 5 ? alt : null;
}

function rowsOf(table: Element): Element[] {
  return table.children.flatMap((child) => {
    if (!isTag(child)) return [];
    if (child.name === "tr") return [child];
    return /^t(?:head|body|foot)$/.test(child.name) ? rowsOf(child) : [];
  });
}

/** Two line breaks in a row say that another paragraph starts. */
function paragraphs(run: readonly Inline[]): Inline[][] {
  const parts: Inline[][] = [[]];
  let breaks = 0;
  for (const inline of run) {
    const isSpace = inline.type === "text" && inline.text.trim() === "";
    if (inline.type === "break") breaks++;
    else if (!isSpace) {
      if (breaks > 1) parts.push([]);
      else if (breaks === 1) parts.at(-1)!.push({ type: "break" });
      breaks = 0;
    }
    if (inline.type !== "break" && !(isSpace && breaks > 0)) parts.at(-1)!.push(inline);
  }
  return parts.map((part) => trimmed(part)).filter((part) => part.length > 0);
}

/** Folds the spaces between the parts of a paragraph and joins those with the same marks. */
export function trimmed(content: readonly Inline[], keep: "breaks" | "nothing" = "nothing"): Inline[] {
  const result: Inline[] = [];
  for (const inline of content) {
    const last = result.at(-1);
    if (inline.type !== "text") {
      if (last?.type === "text" && inline.type === "break" && keep === "nothing")
        last.text = last.text.trimEnd();
      result.push({ ...inline });
      continue;
    }
    const startsLine = !last || (last.type === "break" && keep === "nothing");
    const text =
      startsLine || (last?.type === "text" && last.text.endsWith(" "))
        ? inline.text.replace(/^ +/, "")
        : inline.text;
    if (!text) continue;
    if (last?.type === "text" && JSON.stringify(last.marks ?? []) === JSON.stringify(inline.marks ?? [])) {
      last.text += text;
    } else result.push({ ...inline, text });
  }
  while (result[0]?.type === "break") result.shift();
  for (let last = result.at(-1); last && last.type !== "footnoteRef"; last = result.at(-1)) {
    if (last.type === "text") {
      last.text = last.text.trimEnd();
      if (last.text) break;
    }
    result.pop();
  }
  const [first] = result;
  // In verse, the spaces that open a line are there for a reason.
  if (first?.type === "text" && keep === "nothing") first.text = first.text.trimStart();
  return result.filter((inline) => inline.type !== "text" || inline.text !== "");
}
