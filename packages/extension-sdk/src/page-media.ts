import { isTag } from "domhandler";
import { DomUtils, parseDocument } from "htmlparser2";

export type TextWithMedia = { html: string; media: string[]; heading: string | null };

/** Written in the place of each address, until the server knows what is in it. */
export const placeOf = (position: number) => `media:${position}`;

/** What a text shows, with its complete addresses, each one once. In the text only its place is left. */
export function takeMedia(html: string, baseUrl?: string): TextWithMedia {
  const document = parseDocument(html);
  const places = new Map<string, string>();
  const take = (address: string): string => {
    // What is written inside the page is read with it.
    if (/^data:/i.test(address)) return address;
    const url = URL.parse(address, baseUrl);
    if (!url || !/^https?:$/.test(url.protocol)) return "";
    const known = places.get(url.href) ?? placeOf(places.size);
    places.set(url.href, known);
    return known;
  };
  for (const node of DomUtils.findAll((node) => isTag(node), document.children)) {
    // One picture in several sizes: the one of `src` is always there.
    if (node.name === "source" && node.parent && isTag(node.parent) && node.parent.name === "picture") {
      node.attribs = {};
      continue;
    }
    if (!/^(?:img|video|audio|source)$/.test(node.name)) continue;
    delete node.attribs.srcset;
    for (const name of ["src", "poster"]) {
      const address = node.attribs[name];
      if (address) node.attribs[name] = take(address);
    }
  }
  const first = DomUtils.findOne(
    (node) => /^(?:h[1-6]|p|img|video|audio|table|ul|ol|blockquote)$/.test(node.name),
    document.children,
  );
  const heading =
    first && /^h/.test(first.name) ? DomUtils.textContent(first).replace(/\s+/g, " ").trim() : null;
  return { html: DomUtils.getOuterHTML(document.children), media: [...places.keys()], heading };
}
