import { type Document, type Element, isTag } from "domhandler";
import { parseDocument } from "htmlparser2";
import { folded, textOf } from "./html/page.ts";

/** Entities that a file defines for itself are never expanded, and no other file is loaded. */
export const parseXml = (source: string): Document =>
  parseDocument(source.replace(/^\uFEFF/, "").replace(/<!DOCTYPE[^>[]*(?:\[[^\]]*\])?[^>]*>/gi, ""), {
    xmlMode: true,
  });

/** The name without the prefix, which every program chooses as it likes. */
export const localName = ({ name }: Element) => name.slice(name.indexOf(":") + 1);

export function attribute({ attribs }: Element, name: string): string | undefined {
  if (attribs[name] !== undefined) return attribs[name];
  const key = Object.keys(attribs).find((own) => own.slice(own.indexOf(":") + 1) === name);
  return key === undefined ? undefined : attribs[key];
}

export const childrenOf = (node: Document | Element, name?: string): Element[] =>
  node.children.filter(
    (child): child is Element => isTag(child) && (name === undefined || localName(child) === name),
  );

/** Every element with that name, in the order of the file. */
export function elements(node: Document | Element, name: string): Element[] {
  const result: Element[] = [];
  const pending = childrenOf(node).reverse();
  for (let next = pending.pop(); next; next = pending.pop()) {
    if (localName(next) === name) result.push(next);
    const inside = childrenOf(next);
    for (let index = inside.length - 1; index >= 0; index--) pending.push(inside[index]!);
  }
  return result;
}

export const elementText = (element: Element | undefined) => (element ? folded(textOf(element)) : "");
