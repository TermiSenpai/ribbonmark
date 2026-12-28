import { type Block, blockText, CONTENT_VERSION, type Footnote, type Inline, type Mark } from "@app/content";
import type { Document, Element } from "domhandler";
import { textOf } from "./html/page.ts";
import { isSceneBreak, settleBreaks, trimmed } from "./html/reader.ts";
import type { FileTree, ImportedWork } from "./imported.ts";
import { guessLanguage } from "./language.ts";
import { isGif, linkedPath, mediaKind } from "./media-path.ts";
import { ImportRefusal } from "./refusal.ts";
import { chapterOf, findChapters, splitAt } from "./split.ts";
import { titleFromFile } from "./text.ts";
import type { ImportWarning } from "./warnings.ts";
import { attribute, childrenOf, elements, elementText, localName, parseXml } from "./xml.ts";

const MAIN = "word/document.xml";
const MAX_DEPTH = 60;

type Style = {
  heading: number | null;
  quote: boolean;
  marks: Partial<Record<MarkName, boolean>>;
  basedOn: string;
};
type MarkName = "bold" | "italic" | "underline" | "strike" | "superscript";
type Relationship = { target: string; isExternal: boolean };

export async function readDocx(files: FileTree, fileName: string): Promise<ImportedWork> {
  if (!files.has(MAIN)) throw new ImportRefusal("import.damaged");
  const load = async (path: string) =>
    files.has(path) ? parseXml((await files.read(path)).toString("utf8")) : parseXml("");
  const [main, links, styles, numbering, footnotes, endnotes, noteLinks, core] = await Promise.all(
    [
      MAIN,
      "word/_rels/document.xml.rels",
      "word/styles.xml",
      "word/numbering.xml",
      "word/footnotes.xml",
      "word/endnotes.xml",
      "word/_rels/footnotes.xml.rels",
      "docProps/core.xml",
    ].map(load),
  );
  const reader = new DocxReader(files, readStyles(styles!), readNumbering(numbering!));
  reader.relationships = readRelationships(noteLinks!);
  const notes = [...reader.notes(footnotes!, "footnote", ""), ...reader.notes(endnotes!, "endnote", "e")];
  reader.relationships = readRelationships(links!);
  const [body] = elements(main!, "body");
  const blocks = body ? reader.blocks(body) : [];
  if (blocks.length === 0) throw new ImportRefusal("import.nothing");

  const title = elementText(elements(core!, "title")[0]) || titleFromFile(fileName);
  const author = elementText(elements(core!, "creator")[0]);
  const language = guessLanguage(blocks.slice(0, 200).map(blockText).join(" "));
  const document = { version: CONTENT_VERSION, blocks, footnotes: notes } as const;
  const starts = findChapters(blocks);
  return {
    format: "docx",
    work: { title, ...(author ? { authors: [author] } : {}), ...(language ? { language } : {}) },
    cover: null,
    chapters: starts.length > 0 ? splitAt(document, starts) : [chapterOf(null, blocks, notes)],
    warnings: reader.warnings,
    embedded: new Map(),
  };
}

function readRelationships(document: Document): Map<string, Relationship> {
  return new Map(
    elements(document, "Relationship").map((item) => [
      attribute(item, "Id") ?? "",
      { target: attribute(item, "Target") ?? "", isExternal: attribute(item, "TargetMode") === "External" },
    ]),
  );
}

const valueIn = (parent: Element | undefined, name: string) => {
  const [child] = parent ? childrenOf(parent, name) : [];
  return child && (attribute(child, "val") ?? "");
};

/** In this format, a mark can also be there to say that it is off. */
function marksIn(properties: Element | undefined): Style["marks"] {
  const isOn = (name: string) => {
    const value = valueIn(properties, name);
    return value === undefined ? undefined : !["0", "false", "none", "off"].includes(value);
  };
  const vertical = valueIn(properties, "vertAlign");
  const marks = {
    bold: isOn("b"),
    italic: isOn("i"),
    underline: isOn("u"),
    strike: isOn("strike") ?? isOn("dstrike"),
    superscript: vertical === undefined ? undefined : vertical === "superscript",
  };
  return Object.fromEntries(Object.entries(marks).filter(([, value]) => value !== undefined));
}

function readStyles(document: Document): Map<string, Style> {
  const own = new Map<string, Style>();
  for (const style of elements(document, "style")) {
    const name = (valueIn(style, "name") ?? "").toLowerCase();
    const [paragraph] = childrenOf(style, "pPr");
    const outline = valueIn(paragraph, "outlineLvl");
    const heading = /^heading (\d)$/.exec(name)?.[1];
    own.set(attribute(style, "styleId") ?? "", {
      heading: heading
        ? Number(heading)
        : outline !== undefined && Number(outline) < 9
          ? Number(outline) + 1
          : null,
      quote: /quote/.test(name),
      marks: marksIn(childrenOf(style, "rPr")[0]),
      basedOn: valueIn(style, "basedOn") ?? "",
    });
  }
  const resolved = new Map<string, Style>();
  const resolve = (id: string, seen: ReadonlySet<string>): Style | undefined => {
    const style = own.get(id);
    if (!style || seen.has(id) || seen.size > 20) return undefined;
    const base = resolved.get(style.basedOn) ?? resolve(style.basedOn, new Set([...seen, id]));
    return {
      ...style,
      heading: style.heading ?? base?.heading ?? null,
      quote: style.quote || (base?.quote ?? false),
      marks: { ...base?.marks, ...style.marks },
    };
  };
  for (const id of own.keys()) resolved.set(id, resolve(id, new Set())!);
  return resolved;
}

/** Whether each level of each list has numbers. */
function readNumbering(document: Document): Map<string, boolean[]> {
  const formats = new Map(
    elements(document, "abstractNum").map((list) => [
      attribute(list, "abstractNumId") ?? "",
      childrenOf(list, "lvl").map((level) => !["bullet", "none"].includes(valueIn(level, "numFmt") ?? "")),
    ]),
  );
  return new Map(
    elements(document, "num").map((list) => [
      attribute(list, "numId") ?? "",
      formats.get(valueIn(list, "abstractNumId") ?? "") ?? [],
    ]),
  );
}

type Item = { list: string; level: number; ordered: boolean };

class DocxReader {
  readonly warnings: ImportWarning[] = [];
  relationships = new Map<string, Relationship>();
  private readonly files: FileTree;
  private readonly styles: Map<string, Style>;
  private readonly numbering: Map<string, boolean[]>;
  private nextId = 0;

  constructor(files: FileTree, styles: Map<string, Style>, numbering: Map<string, boolean[]>) {
    this.files = files;
    this.styles = styles;
    this.numbering = numbering;
  }

  notes(document: Document, name: string, prefix: string): Footnote[] {
    return elements(document, name).flatMap((note) => {
      const type = attribute(note, "type");
      if (type && type !== "normal") return [];
      const id = `${prefix}${attribute(note, "id") ?? ""}`;
      const blocks = this.blocks(note);
      return blocks.length > 0 ? [{ id, blocks }] : [];
    });
  }

  blocks(parent: Element, depth = 0): Block[] {
    if (depth > MAX_DEPTH) return [this.paragraph([{ type: "text", text: textOf(parent) }])];
    const result: Block[] = [];
    const blanks = new Set<Block>();
    for (const child of childrenOf(parent)) {
      switch (localName(child)) {
        case "p":
          this.readParagraph(child, result, blanks);
          break;
        case "tbl":
          this.table(child, result, depth);
          break;
        case "sdt":
        case "sdtContent":
        case "ins":
        case "smartTag":
        case "customXml":
        case "moveTo":
          result.push(...this.blocks(child, depth + 1));
          break;
      }
    }
    return settleBreaks(result, blanks).blocks;
  }

  private id() {
    return `d${this.nextId++}`;
  }

  private paragraph(content: Inline[]): Block {
    return { id: this.id(), type: "paragraph", content };
  }

  private readParagraph(element: Element, result: Block[], blanks: Set<Block>) {
    const [properties] = childrenOf(element, "pPr");
    const style = this.styles.get(valueIn(properties, "pStyle") ?? "");
    const outline = Number(valueIn(properties, "outlineLvl") ?? Number.NaN);
    const heading = style?.heading ?? (outline < 9 ? outline + 1 : null);
    const parts: (Inline | Block)[] = [];
    // The marks of a style of paragraph are how it looks, and not something to stress.
    this.runs(element, {}, null, parts, 0);

    const own: Block[] = [];
    let run: Inline[] = [];
    const flush = () => {
      const content = trimmed(run);
      run = [];
      if (content.length === 0) return;
      const text = content.map((item) => (item.type === "text" ? item.text : "")).join("");
      if (content.length === 1 && isSceneBreak(text)) own.push({ id: this.id(), type: "sceneBreak" });
      else if (heading !== null) {
        own.push({ id: this.id(), type: "heading", level: Math.min(heading + 1, 4) as 2 | 3 | 4, content });
      } else own.push(this.paragraph(content));
    };
    for (const part of parts) {
      if ("id" in part) {
        flush();
        own.push(part);
      } else run.push(part);
    }
    flush();
    if (own.length === 0) {
      const blank: Block = { id: this.id(), type: "sceneBreak" };
      blanks.add(blank);
      result.push(blank);
      return;
    }
    const item = heading === null ? this.itemOf(properties) : null;
    if (item) addItem(result, item, own, () => this.id());
    else if (style?.quote) {
      const last = result.at(-1);
      if (last?.type === "quote") last.blocks.push(...own);
      else result.push({ id: this.id(), type: "quote", blocks: own });
    } else result.push(...own);
  }

  private itemOf(properties: Element | undefined): Item | null {
    const [numbers] = properties ? childrenOf(properties, "numPr") : [];
    const list = valueIn(numbers, "numId");
    const levels = this.numbering.get(list ?? "");
    if (!list || !levels) return null;
    const level = Math.min(Math.max(Number(valueIn(numbers, "ilvl") ?? 0) || 0, 0), 8);
    return { list, level, ordered: levels[level] ?? false };
  }

  private runs(
    parent: Element,
    inherited: Style["marks"],
    href: string | null,
    out: (Inline | Block)[],
    depth: number,
  ) {
    if (depth > MAX_DEPTH) return;
    for (const child of childrenOf(parent)) {
      switch (localName(child)) {
        case "r": {
          const [properties] = childrenOf(child, "rPr");
          const hidden = valueIn(properties, "vanish");
          if (hidden !== undefined && !["0", "false"].includes(hidden)) break;
          const style = this.styles.get(valueIn(properties, "rStyle") ?? "");
          this.run(child, { ...inherited, ...style?.marks, ...marksIn(properties) }, href, out, depth);
          break;
        }
        case "hyperlink": {
          const { target, isExternal } = this.relationships.get(attribute(child, "id") ?? "") ?? {};
          const isWeb = isExternal && /^(?:https?:|mailto:)/i.test(target ?? "");
          this.runs(child, inherited, isWeb ? target! : href, out, depth + 1);
          break;
        }
        case "ins":
        case "moveTo":
        case "smartTag":
        case "fldSimple":
        case "sdt":
        case "sdtContent":
        case "customXml":
        case "dir":
        case "bdo":
          this.runs(child, inherited, href, out, depth + 1);
          break;
      }
    }
  }

  private run(
    run: Element,
    marks: Style["marks"],
    href: string | null,
    out: (Inline | Block)[],
    depth: number,
  ) {
    const own: Mark[] = (["bold", "italic", "underline", "strike", "superscript"] as const)
      .filter((type) => marks[type] && !(href && type === "underline"))
      .map((type) => ({ type }));
    if (href) own.push({ type: "link", href });
    const push = (text: string) =>
      out.push({ type: "text", text, ...(own.length > 0 ? { marks: own } : {}) });
    for (const child of childrenOf(run)) {
      switch (localName(child)) {
        case "t":
          push(textOf(child).replace(/\s+/g, (space) => (space.includes("\u00a0") ? space : " ")));
          break;
        case "tab":
          push(" ");
          break;
        case "noBreakHyphen":
          push("\u2011");
          break;
        case "br":
        case "cr":
          if (!["page", "column"].includes(attribute(child, "type") ?? "")) out.push({ type: "break" });
          break;
        case "footnoteReference":
          out.push({ type: "footnoteRef", footnoteId: attribute(child, "id") ?? "" });
          break;
        case "endnoteReference":
          out.push({ type: "footnoteRef", footnoteId: `e${attribute(child, "id") ?? ""}` });
          break;
        case "drawing":
        case "pict":
        case "object":
          this.pictures(child, out, depth);
          break;
        case "AlternateContent": {
          // The same thing twice, for programs of different years.
          const [choice] = childrenOf(child);
          if (choice) this.pictures(choice, out, depth);
          break;
        }
      }
    }
  }

  private pictures(element: Element, out: (Inline | Block)[], depth: number) {
    const alt = elements(element, "docPr").map((item) => attribute(item, "descr") ?? "")[0] ?? "";
    for (const picture of [...elements(element, "blip"), ...elements(element, "imagedata")]) {
      const id = attribute(picture, "embed") ?? attribute(picture, "link") ?? attribute(picture, "id") ?? "";
      const relationship = this.relationships.get(id);
      if (!relationship) continue;
      if (relationship.isExternal) {
        this.warnings.push({ code: "media.remote", detail: relationship.target.slice(0, 200) });
        continue;
      }
      const src = linkedPath(MAIN, relationship.target);
      if (!src || mediaKind(src) !== "image" || !this.files.has(src)) {
        this.warnings.push({
          code: src && this.files.has(src) ? "media.unknownType" : "media.notFound",
          detail: src ?? id,
        });
        continue;
      }
      out.push({
        id: this.id(),
        type: "media",
        media: { kind: "image", src, alt: alt.trim(), ...(isGif(src) ? { animated: true } : {}) },
      });
    }
    for (const box of elements(element, "txbxContent")) out.push(...this.blocks(box, depth + 1));
  }

  private table(table: Element, result: Block[], depth: number) {
    const rows = childrenOf(table, "tr").map((row) =>
      childrenOf(row, "tc").map((cell) => {
        const [properties] = childrenOf(cell, "tcPr");
        const span = Math.min(Math.max(Number(valueIn(properties, "gridSpan") ?? 1) || 1, 1), 40);
        return { blocks: this.blocks(cell, depth + 1), span };
      }),
    );
    const cells = rows.flat();
    const isGrid =
      rows.some((row) => row.length > 1) &&
      cells.every(({ blocks }) => blocks.every((block) => "content" in block));
    if (!isGrid) {
      result.push(...cells.flatMap(({ blocks }) => blocks));
      return;
    }
    const grid = rows.map((row) =>
      row.flatMap(({ blocks, span }): Inline[][] => [
        blocks.flatMap((block, index): Inline[] =>
          "content" in block ? [...(index > 0 ? [{ type: "break" } as const] : []), ...block.content] : [],
        ),
        ...Array.from({ length: span - 1 }, () => []),
      ]),
    );
    const columns = Math.max(...grid.map((row) => row.length));
    const [header = [], ...body] = grid.map((row) => [
      ...row,
      ...Array.from({ length: columns - row.length }, (): Inline[] => []),
    ]);
    result.push({ id: this.id(), type: "table", header, rows: body });
  }
}

type List = Extract<Block, { type: "list" }>;

/** A paragraph only says its list and its level: which one it goes inside is told by the one before. */
function addItem(result: Block[], { level, ordered }: Item, blocks: Block[], id: () => string) {
  let siblings = result;
  for (let depth = 0; depth < level; depth++) {
    const last = siblings.at(-1);
    const item = last?.type === "list" ? last.items.at(-1) : undefined;
    if (!item) break;
    siblings = item;
  }
  const last = siblings.at(-1);
  if (last?.type === "list" && last.ordered === ordered) last.items.push(blocks);
  else siblings.push({ id: id(), type: "list", ordered, items: [blocks] } satisfies List);
}
