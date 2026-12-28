import { type ReadingProfile, readingProfiles } from "@app/content";
import { type ChildNode, type Document, Element, isTag, isText, Text } from "domhandler";
import { parseDocument } from "htmlparser2";
import { linkedPath } from "../media-path.ts";

/** Enough for any real page, and few enough to walk it without filling the stack. */
const MAX_DEPTH = 200;

const blockTags = new Set(
  `address article aside audio blockquote body center dd details dialog dir div dl dt fieldset figcaption figure
  footer form h1 h2 h3 h4 h5 h6 header hgroup hr html iframe img image li main menu nav object ol p picture pre
  section svg table tbody td tfoot th thead tr ul video`.split(/\s+/),
);

export const isBlockTag = (name: string) => blockTags.has(name);

/** A page already read, with what is needed to find its parts. */
export class Page {
  readonly path: string;
  readonly root: Document;
  readonly ids = new Map<string, Element>();
  readonly links: Element[] = [];
  /** Styles written in the page, and the files with the rest of them. */
  readonly css: string[] = [];
  readonly stylesheets: string[] = [];
  title: string | null = null;
  language: string | null = null;
  /** How this app said that it is read, when it wrote the page. */
  readingProfile: ReadingProfile | undefined;
  private readonly withBlocks = new Set<Element>();

  constructor(source: string, path: string) {
    this.path = path;
    // A book writes <a id="x"/> or <title/>, and a browser would leave them open.
    this.root = parseDocument(source.replace(/^\uFEFF/, ""), {
      recognizeSelfClosing: true,
      recognizeCDATA: true,
    });
    this.walk();
  }

  /** Whether there are paragraphs, pictures or other blocks inside. */
  hasBlocks(element: Element): boolean {
    return this.withBlocks.has(element);
  }

  private walk() {
    const pending: { node: ChildNode; depth: number }[] = this.root.children.map((node) => ({
      node,
      depth: 0,
    }));
    // From the last to the first, so that the ids and links come in the order of the page.
    pending.reverse();
    for (let next = pending.pop(); next; next = pending.pop()) {
      const { node, depth } = next;
      if (!isTag(node)) continue;
      this.note(node);
      if (depth >= MAX_DEPTH) {
        const text = new Text(textOf(node));
        text.parent = node;
        node.children = [text];
        continue;
      }
      for (let index = node.children.length - 1; index >= 0; index--) {
        pending.push({ node: node.children[index]!, depth: depth + 1 });
      }
    }
  }

  private note(element: Element) {
    const { name, attribs } = element;
    if (attribs.id && !this.ids.has(attribs.id)) this.ids.set(attribs.id, element);
    if (isBlockTag(name)) {
      let parent = element.parent;
      while (parent instanceof Element && !this.withBlocks.has(parent)) {
        this.withBlocks.add(parent);
        parent = parent.parent;
      }
    }
    if (name === "a" && attribs.name && !this.ids.has(attribs.name)) this.ids.set(attribs.name, element);
    if (name === "a" && attribs.href) this.links.push(element);
    else if (name === "title") this.title ??= folded(textOf(element)) || null;
    else if (name === "style") this.css.push(textOf(element));
    else if (name === "html" || name === "body") {
      this.language = attribs.lang || attribs["xml:lang"] || this.language;
      this.readingProfile ??= readingProfiles.find((profile) => profile === attribs["data-reading-profile"]);
    } else if (name === "link" && /\bstylesheet\b/i.test(attribs.rel ?? "") && attribs.href) {
      const path = linkedPath(this.path, attribs.href);
      if (path) this.stylesheets.push(path);
    }
  }
}

export const folded = (text: string) => text.replace(/\s+/g, " ").trim();

/** Without calling itself: a hostile page can nest its tags as much as it wants. */
export function textOf(node: ChildNode | Document): string {
  let text = "";
  const pending: ChildNode[] = "children" in node ? [...node.children].reverse() : [node];
  for (let next = pending.pop(); next; next = pending.pop()) {
    if (isText(next)) text += next.data;
    else if ("children" in next && !(isTag(next) && (next.name === "script" || next.name === "rt"))) {
      for (let index = next.children.length - 1; index >= 0; index--) pending.push(next.children[index]!);
    }
  }
  return text;
}
