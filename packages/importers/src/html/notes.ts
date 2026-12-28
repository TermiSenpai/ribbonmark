import { Element, isTag } from "domhandler";
import { isRemote, linkedPath } from "../media-path.ts";
import { folded, isBlockTag, type Page, textOf } from "./page.ts";

export type Note = { id: string; page: Page; element: Element; label: string };

/** Notes of one or more pages: which links call them and what each one says. */
export class Notes {
  private readonly calls = new Map<Element, Note>();
  private readonly bodies = new Map<Element, Note>();
  private readonly returns = new Set<Element>();

  constructor(pages: readonly Page[]) {
    const byPath = new Map(pages.map((page) => [page.path, page]));
    const ids = new Set<string>();
    for (const page of pages) {
      for (const link of page.links) {
        if (this.returns.has(link)) continue;
        const target = targetOf(byPath, page, link);
        const element = target && blockOf(target.element);
        if (!target || !element || !isNote(byPath, link, target.page, element)) continue;
        let note = this.bodies.get(element);
        if (!note) {
          note = { id: idFor(link, ids), page: target.page, element, label: folded(textOf(link)) };
          this.bodies.set(element, note);
        }
        this.calls.set(link, note);
        for (const back of linksIn(element)) {
          if (this.calls.has(back)) continue;
          if (isReturn(byPath, target.page, back, link)) this.returns.add(back);
        }
      }
    }
  }

  calledBy(link: Element): Note | undefined {
    return this.calls.get(link);
  }

  /** The text of a note is not told twice. */
  isBody(element: Element): boolean {
    return this.bodies.has(element);
  }

  /** The arrow or number of a note that leads back to the text. */
  isReturn(link: Element): boolean {
    return this.returns.has(link) || typeOf(link).includes("backlink");
  }

  isEmptied(page: Page): boolean {
    return [...this.bodies.values()].some((note) => note.page === page);
  }
}

const typeOf = ({ attribs }: Element) => `${attribs["epub:type"] ?? ""} ${attribs.role ?? ""}`;

function targetOf(pages: Map<string, Page>, from: Page, link: Element) {
  const href = link.attribs.href ?? "";
  const hash = href.indexOf("#");
  if (hash === -1 || isRemote(href)) return null;
  const path = hash === 0 ? from.path : linkedPath(from.path, href);
  const page = path === null ? undefined : pages.get(path);
  const id = href.slice(hash + 1);
  const element = page?.ids.get(id) ?? page?.ids.get(unescaped(id));
  return page && element ? { page, element } : null;
}

const unescaped = (id: string) => {
  try {
    return decodeURIComponent(id);
  } catch {
    return id;
  }
};

/** The paragraph, item or box around a target, which is often only an empty anchor. */
function blockOf(element: Element): Element | null {
  let current: Element | null = element;
  while (current && !isBlockTag(current.name)) {
    current = current.parent instanceof Element ? current.parent : null;
  }
  return current && !/^(?:body|html|main|section|article|tr|td|th|table|ul|ol)$/.test(current.name)
    ? current
    : null;
}

function linksIn(element: Element): Element[] {
  const own = element.name === "a" && element.attribs.href ? [element] : [];
  return [...own, ...element.children.flatMap((child) => (isTag(child) ? linksIn(child) : []))];
}

function isInside(node: Element, container: Element): boolean {
  let current: Element | null = node;
  while (current) {
    if (current === container) return true;
    current = current.parent instanceof Element ? current.parent : null;
  }
  return false;
}

function isReturn(pages: Map<string, Page>, page: Page, back: Element, call: Element): boolean {
  const target = targetOf(pages, page, back)?.element;
  return target !== undefined && (isInside(target, blockOf(call) ?? call) || isInside(call, target));
}

const LABEL = /^[[(]?(?:\d{1,4}|[*†‡§]{1,4}|[a-z]|[ivxl]{1,6})[\])]?$/i;

function isNote(pages: Map<string, Page>, link: Element, page: Page, body: Element): boolean {
  if (isInside(link, body) || /^h[1-6]$/.test(body.name)) return false;
  if (/noteref/.test(typeOf(link))) return true;
  const label = folded(textOf(link));
  if (!LABEL.test(label)) return false;
  if (/footnote|endnote|rearnote/.test(typeOf(body))) return true;
  const text = folded(textOf(body));
  if (text.length > 5000) return false;
  const number = label.replace(/[[\]()]/g, "");
  if (linksIn(body).some((back) => isReturn(pages, page, back, link))) return true;
  return (
    new RegExp(`^[[(]?${number.replace(/[*]/g, "\\*")}[\\])]?[.:\\s]`, "i").test(text) &&
    text.length > number.length + 2
  );
}

function idFor(link: Element, used: Set<string>): string {
  const own = (link.attribs.href ?? "").split("#")[1]?.toLowerCase().replace(/^fn-/, "") ?? "";
  let id = /^[a-z\d-]{1,20}$/.test(own) ? own : `n${used.size + 1}`;
  while (used.has(id)) id = `n${used.size + 1}-${id}`.slice(0, 40);
  used.add(id);
  return id;
}
