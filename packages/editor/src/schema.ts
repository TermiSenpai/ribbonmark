import { type CalloutKind, calloutKinds, type Media, mediaSchema } from "@app/content";
import {
  type AttributeSpec,
  type DOMOutputSpec,
  type MarkSpec,
  type Node,
  type NodeSpec,
  Schema,
  type TagParseRule,
} from "prosemirror-model";
import { tableNodes } from "prosemirror-tables";

/** The id that a block keeps for life. New blocks get theirs from the ids plugin. */
const identity: Record<string, AttributeSpec> = { id: { default: null } };

const idOf = (element: HTMLElement) => ({ id: element.dataset.id ?? null });
const shown = (node: Node, more: Record<string, string> = {}) => ({
  ...(node.attrs.id ? { "data-id": node.attrs.id as string } : {}),
  ...more,
});

/** Blocks that are one piece travel in the clipboard as JSON, and are checked when they come back. */
const piece = (name: string, attribute: string, read: (value: unknown) => object | null) => ({
  parseDOM: [
    {
      tag: `div[data-${name}]`,
      getAttrs: (element: HTMLElement) => {
        try {
          const attrs = read(JSON.parse(element.getAttribute(`data-${name}`)!));
          return attrs ? { ...idOf(element), ...attrs } : false;
        } catch {
          return false;
        }
      },
    },
  ] satisfies TagParseRule[],
  toDOM: (node: Node): DOMOutputSpec => [
    "div",
    shown(node, { [`data-${name}`]: JSON.stringify(node.attrs[attribute]) }),
  ],
});

const readMedia = (value: unknown): Media | null => mediaSchema.safeParse(value).data ?? null;

const tables = tableNodes({ tableGroup: "block", cellContent: "inline*", cellAttributes: {} });

const nodes = {
  doc: { content: "block+ footnote*", attrs: { readingProfile: { default: null } } },
  paragraph: {
    group: "block",
    content: "inline*",
    attrs: identity,
    parseDOM: [{ tag: "p", getAttrs: idOf }],
    toDOM: (node) => ["p", shown(node), 0],
  },
  heading: {
    group: "block",
    content: "inline*",
    attrs: { ...identity, level: { default: 2 } },
    defining: true,
    // The title of the chapter is the only first level heading there is.
    parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({
      tag: `h${level}`,
      getAttrs: (element: HTMLElement) => ({ ...idOf(element), level: Math.min(4, Math.max(2, level)) }),
    })),
    toDOM: (node) => [`h${node.attrs.level}`, shown(node), 0],
  },
  verse: {
    group: "block",
    content: "inline*",
    attrs: identity,
    defining: true,
    parseDOM: [{ tag: "p[data-verse]", priority: 60, getAttrs: idOf }],
    toDOM: (node) => ["p", shown(node, { "data-verse": "" }), 0],
  },
  codeBlock: {
    group: "block",
    content: "text*",
    marks: "",
    code: true,
    defining: true,
    attrs: { ...identity, language: { default: null } },
    parseDOM: [
      {
        tag: "pre",
        preserveWhitespace: "full",
        getAttrs: (element) => ({ ...idOf(element), language: element.dataset.language ?? null }),
      },
    ],
    toDOM: (node) => [
      "pre",
      shown(node, node.attrs.language ? { "data-language": node.attrs.language } : {}),
      ["code", 0],
    ],
  },
  sceneBreak: {
    group: "block",
    attrs: identity,
    parseDOM: [{ tag: "hr", getAttrs: idOf }],
    toDOM: (node) => ["hr", shown(node)],
  },
  list: {
    group: "block",
    content: "listItem+",
    attrs: { ...identity, ordered: { default: false }, start: { default: null } },
    parseDOM: [
      { tag: "ul", getAttrs: (element) => ({ ...idOf(element), ordered: false }) },
      {
        tag: "ol",
        getAttrs: (element) => ({
          ...idOf(element),
          ordered: true,
          start: element.hasAttribute("start") ? (element as HTMLOListElement).start : null,
        }),
      },
    ],
    toDOM: (node) =>
      node.attrs.ordered
        ? ["ol", shown(node, node.attrs.start === null ? {} : { start: String(node.attrs.start) }), 0]
        : ["ul", shown(node), 0],
  },
  listItem: {
    content: "block+",
    defining: true,
    parseDOM: [{ tag: "li" }],
    toDOM: () => ["li", 0],
  },
  quote: {
    group: "block",
    content: "block+",
    attrs: identity,
    defining: true,
    parseDOM: [{ tag: "blockquote", getAttrs: idOf }],
    toDOM: (node) => ["blockquote", shown(node), 0],
  },
  callout: {
    group: "block",
    content: "block+",
    attrs: { ...identity, kind: { default: "letter" }, title: { default: null } },
    defining: true,
    parseDOM: [
      {
        tag: "aside[data-kind]",
        getAttrs: (element) =>
          calloutKinds.includes(element.dataset.kind as CalloutKind) && {
            ...idOf(element),
            kind: element.dataset.kind,
            title: element.dataset.title ?? null,
          },
      },
    ],
    toDOM: (node) => [
      "aside",
      shown(node, {
        "data-kind": node.attrs.kind,
        ...(node.attrs.title ? { "data-title": node.attrs.title } : {}),
      }),
      0,
    ],
  },
  table: {
    ...tables.table,
    attrs: identity,
    parseDOM: [{ tag: "table", getAttrs: idOf }],
    toDOM: (node) => ["table", shown(node), ["tbody", 0]],
  },
  table_row: tables.table_row,
  table_header: tables.table_header,
  table_cell: tables.table_cell,
  media: {
    group: "block",
    attrs: { ...identity, media: {} },
    draggable: true,
    ...piece("media", "media", (value) => {
      const media = readMedia(value);
      return media && { media };
    }),
  },
  gallery: {
    group: "block",
    attrs: { ...identity, items: { default: [] } },
    draggable: true,
    ...piece("gallery", "items", (value) => ({
      items: (Array.isArray(value) ? value : []).map(readMedia).filter((item) => item !== null),
    })),
  },
  /** Written by a newer version of the app: it can be moved or removed, not changed. */
  unknown: {
    group: "block",
    attrs: { ...identity, original: {} },
    ...piece("unknown", "original", (value) => {
      const { originalType, raw } = (value ?? {}) as { originalType?: unknown; raw?: unknown };
      return typeof originalType === "string" ? { original: { originalType, raw } } : null;
    }),
  },
  footnote: {
    content: "block+",
    attrs: { noteId: {} },
    isolating: true,
    defining: true,
    selectable: false,
    toDOM: (node) => ["section", { "data-footnote": node.attrs.noteId }, 0],
  },
  text: { group: "inline" },
  break: {
    group: "inline",
    inline: true,
    selectable: false,
    linebreakReplacement: true,
    parseDOM: [{ tag: "br" }],
    toDOM: () => ["br"],
  },
  footnoteRef: {
    group: "inline",
    inline: true,
    attrs: { noteId: {} },
    parseDOM: [
      { tag: "sup[data-note]", priority: 60, getAttrs: (element) => ({ noteId: element.dataset.note! }) },
    ],
    toDOM: (node) => ["sup", { "data-note": node.attrs.noteId }],
  },
} satisfies Record<string, NodeSpec>;

const SAFE_LINK = /^(https?:|mailto:)/i;

/** An address that is safe to follow, or null. Without a protocol it is taken as a web page. */
export function safeHref(value: string): string | null {
  const text = value.trim();
  if (SAFE_LINK.test(text)) return URL.canParse(text) ? text : null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) || !/^[^\s/]+\.[^\s]+$/.test(text)) return null;
  return `https://${text}`;
}

/** From the outside in: the order in which they wrap the text. */
const marks = {
  link: {
    attrs: { href: {} },
    inclusive: false,
    parseDOM: [
      {
        tag: "a[href]",
        getAttrs: (element) => {
          const href = element.getAttribute("href")!;
          return SAFE_LINK.test(href) && { href };
        },
      },
    ],
    toDOM: (mark) => ["a", { href: mark.attrs.href }, 0],
  },
  language: {
    attrs: { lang: {} },
    // Word writes the language of every word, so only ours counts.
    parseDOM: [{ tag: "span[data-lang]", getAttrs: (element) => ({ lang: element.dataset.lang }) }],
    toDOM: (mark) => ["span", { lang: mark.attrs.lang, "data-lang": mark.attrs.lang }, 0],
  },
  bold: {
    parseDOM: [
      { tag: "strong" },
      // Google Docs wraps everything it copies in a <b> that is not bold.
      { tag: "b", getAttrs: (element) => element.style.fontWeight !== "normal" && null },
      { style: "font-weight", getAttrs: (value) => /^(bold(er)?|[6-9]\d{2})$/.test(value) && null },
      { style: "font-weight=normal", clearMark: (mark) => mark.type.name === "bold" },
      { style: "font-weight=400", clearMark: (mark) => mark.type.name === "bold" },
    ],
    toDOM: () => ["strong", 0],
  },
  italic: {
    parseDOM: [
      { tag: "em" },
      { tag: "i" },
      { style: "font-style=italic" },
      { style: "font-style=normal", clearMark: (mark) => mark.type.name === "italic" },
    ],
    toDOM: () => ["em", 0],
  },
  underline: {
    parseDOM: [
      { tag: "u" },
      { style: "text-decoration=underline" },
      { style: "text-decoration-line=underline" },
    ],
    toDOM: () => ["u", 0],
  },
  strike: {
    parseDOM: [
      { tag: "s" },
      { tag: "del" },
      { tag: "strike" },
      { style: "text-decoration=line-through" },
      { style: "text-decoration-line=line-through" },
    ],
    toDOM: () => ["s", 0],
  },
  superscript: {
    parseDOM: [{ tag: "sup" }, { style: "vertical-align=super" }],
    toDOM: () => ["sup", 0],
  },
  code: { code: true, parseDOM: [{ tag: "code" }], toDOM: () => ["code", 0] },
} satisfies Record<string, MarkSpec>;

export const schema = new Schema({ nodes, marks });
