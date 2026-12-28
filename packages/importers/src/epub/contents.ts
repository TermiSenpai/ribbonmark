import { type Element, isTag } from "domhandler";
import { folded, Page, textOf } from "../html/page.ts";
import type { FileTree } from "../imported.ts";
import { linkedPath } from "../media-path.ts";
import { attribute, childrenOf, elements, elementText, parseXml } from "../xml.ts";
import type { BookPackage } from "./package.ts";

/** A line of the contents. Depth 0 is the outermost one. */
export type ContentsEntry = { title: string; path: string; fragment: string | null; depth: number };

const MAX_DEPTH = 8;

export async function readContents(files: FileTree, book: BookPackage): Promise<ContentsEntry[]> {
  const { navigation, ncx } = book;
  if (navigation && files.has(navigation.path)) {
    const entries = fromNavigation((await files.read(navigation.path)).toString("utf8"), navigation.path);
    if (entries.length > 0) return entries;
  }
  if (!ncx || !files.has(ncx.path)) return [];
  const map = elements(parseXml((await files.read(ncx.path)).toString("utf8")), "navMap")[0];
  return map ? fromNcx(map, ncx.path, 0) : [];
}

function entry(title: string, from: string, href: string, depth: number): ContentsEntry[] {
  const [target = "", fragment = ""] = href.split("#");
  const path = target ? linkedPath(from, target) : from;
  return path && title ? [{ title, path, fragment: fragment || null, depth }] : [];
}

function fromNcx(parent: Element, path: string, depth: number): ContentsEntry[] {
  return childrenOf(parent, "navPoint").flatMap((point) => {
    const [label] = childrenOf(point, "navLabel");
    const [content] = childrenOf(point, "content");
    const own = content ? entry(elementText(label), path, attribute(content, "src") ?? "", depth) : [];
    return depth < MAX_DEPTH ? [...own, ...fromNcx(point, path, depth + 1)] : own;
  });
}

function fromNavigation(source: string, path: string): ContentsEntry[] {
  const page = new Page(source, path);
  const navs = elements(page.root, "nav");
  const isContents = (nav: Element) =>
    /\b(?:doc-)?toc\b/.test(`${nav.attribs["epub:type"]} ${nav.attribs.role}`);
  const nav = navs.find(isContents) ?? navs[0];
  const [list] = nav ? elements(nav, "ol") : [];
  const read = (items: Element, depth: number): ContentsEntry[] =>
    childrenOf(items, "li").flatMap((item) => {
      const inside = item.children.filter(isTag);
      const link = inside.flatMap((child) => (child.name === "a" ? [child] : elements(child, "a"))).at(0);
      const sublist = childrenOf(item, "ol")[0];
      const isOwn = link && !(sublist && elements(sublist, "a").includes(link));
      const own = isOwn ? entry(folded(textOf(link)), path, link.attribs.href ?? "", depth) : [];
      return sublist && depth < MAX_DEPTH ? [...own, ...read(sublist, depth + 1)] : own;
    });
  return list ? read(list, 0) : [];
}
