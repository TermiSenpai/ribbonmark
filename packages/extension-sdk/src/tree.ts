import { type ChildNode, isTag, isText } from "domhandler";
import { parseDocument } from "htmlparser2";

/** What the extension sees of a page: elements with their name, and texts. */
export type TreeNode = { name: string; attributes: Record<string, string>; children: (TreeNode | string)[] };

const DEEPEST = 200;

/** Programs, styles and comments are left out: nothing in them is to be read. */
export function treeOf(source: string, isXml: boolean): TreeNode {
  const clean = isXml ? source.replace(/<!DOCTYPE[^>[]*(?:\[[^\]]*\])?[^>]*>/gi, "") : source;
  const document = parseDocument(clean, { xmlMode: isXml });
  const own = (name: string) => (isXml ? name.slice(name.indexOf(":") + 1) : name);
  const inside = (children: ChildNode[], depth: number): TreeNode["children"] =>
    children.flatMap((child): (TreeNode | string)[] => {
      if (isText(child)) return [child.data];
      if (child.type === "cdata") return inside(child.children, depth);
      if (!isTag(child) || (!isXml && /^(?:script|style|noscript)$/.test(child.name)) || depth > DEEPEST)
        return [];
      return [
        { name: own(child.name), attributes: child.attribs, children: inside(child.children, depth + 1) },
      ];
    });
  return { name: "", attributes: {}, children: inside(document.children, 0) };
}
