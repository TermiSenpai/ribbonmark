import { type Block, blockText } from "@app/content";
import type { ParsedChapter } from "../markdown.ts";
import { isRemote, linkedPath } from "../media-path.ts";
import { chapterOf } from "../split.ts";
import { Notes } from "./notes.ts";
import { folded, Page } from "./page.ts";
import { HtmlReader } from "./reader.ts";
import { StyleSheet } from "./styles.ts";

export type HtmlOptions = {
  path: string;
  has(path: string): boolean;
  /** Text of the style files that the page asks for. */
  css?(path: string): string | undefined;
};

export type HtmlChapter = ParsedChapter & {
  embedded: Map<string, Buffer>;
  language: string | null;
  /** The name of the page, which is not always the title of its text. */
  pageTitle: string | null;
  /** Other pages that it leads to, in order. */
  pages: string[];
};

/** A page that is a chapter, or a whole work, by itself. */
export function readHtml(source: string, { path, has, css }: HtmlOptions): HtmlChapter {
  const page = new Page(source, path);
  const styles = new StyleSheet();
  for (const file of page.stylesheets) styles.add(css?.(file) ?? "");
  for (const text of page.css) styles.add(text);
  const embedded = new Map<string, Buffer>();
  const reader = new HtmlReader({
    files: {
      has,
      embed(extension, data) {
        const name = `embedded/${embedded.size + 1}.${extension}`;
        embedded.set(name, data);
        return name;
      },
    },
    styles,
    notes: new Notes([page]),
    language: page.language ?? "",
  });
  const { title, blocks: body } = takeTitle(reader.read(page).blocks, page.title);
  const { document } = chapterOf(title, body, reader.footnotes);
  const warnings = [...reader.warnings];
  if (title === null) warnings.push({ code: "chapter.missingTitle" });
  if (document.blocks.length === 0) warnings.push({ code: "chapter.empty" });
  return {
    title,
    document,
    warnings,
    embedded,
    language: page.language,
    pageTitle: page.title,
    pages: page.links.flatMap(({ attribs: { href = "" } }) =>
      isRemote(href) || href.startsWith("#") ? [] : (linkedPath(path, href) ?? []),
    ),
  };
}

/** The heading that opens the text is its title. Without one, the name that the page has. */
function takeTitle(blocks: Block[], name: string | null): { title: string | null; blocks: Block[] } {
  const [first, ...rest] = blocks;
  if (first?.type !== "heading") return { title: name, blocks };
  return { title: folded(blockText(first)) || name, blocks: rest };
}
