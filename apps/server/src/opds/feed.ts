import type { WorkSummary } from "@app/api-contract";

const CATALOG = "application/atom+xml;profile=opds-catalog";
export const NAVIGATION = `${CATALOG};kind=navigation`;
export const ACQUISITION = `${CATALOG};kind=acquisition`;
export const SEARCH = "application/opensearchdescription+xml";

export type Link = { rel: string; href: string; type: string; title?: string };
export type Feed = {
  id: string;
  title: string;
  updated: string;
  links: Link[];
  sections?: { id: string; title: string; href: string; type: string }[];
  works?: WorkSummary[];
};

const ILLEGAL = /[^\P{Cc}\t\n\r]|[\ufffe\uffff]/gu;
export const escapeXml = (text: string) =>
  text
    .replace(ILLEGAL, "")
    .replace(/[&<>"]/g, (letter) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[letter]!);

const tag = (name: string, text: string) => `<${name}>${escapeXml(text)}</${name}>`;
const link = (values: Link) =>
  `<link${Object.entries(values)
    .map(([name, value]) => ` ${name}="${escapeXml(value)}"`)
    .join("")}/>`;

export function writeFeed({ id, title, updated, links, sections = [], works = [] }: Feed): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/terms/" xmlns:opds="http://opds-spec.org/2010/catalog">',
    tag("id", id),
    tag("title", title),
    tag("updated", updated),
    ...links.map(link),
    ...sections.map((section) =>
      [
        "<entry>",
        tag("id", section.id),
        tag("title", section.title),
        tag("updated", updated),
        link({ rel: "subsection", href: section.href, type: section.type }),
        "</entry>",
      ].join(""),
    ),
    ...works.map(writeWork),
    "</feed>",
  ].join("\n");
}

/** When something of it changed for the last time. */
export const updatedAt = ({ addedAt, newChapters }: WorkSummary) =>
  [addedAt, ...newChapters.map((chapter) => chapter.addedAt)].sort().at(-1)!;

function writeWork(work: WorkSummary): string {
  const { id, title, authors, language, synopsis, genres, tags, coverAssetId, pages, words } = work;
  const base = `/opds/works/${encodeURIComponent(id)}`;
  const files: Link[] = [
    { rel: "http://opds-spec.org/acquisition", href: `${base}/epub`, type: "application/epub+zip" },
  ];
  // Told by its pictures: the programs for comics want them alone, and take the first file.
  if (pages > 0) {
    const comic = { ...files[0]!, href: `${base}/cbz`, type: "application/vnd.comicbook+zip" };
    if (words < pages * 50) files.unshift(comic);
    else files.push(comic);
  }
  return [
    "<entry>",
    tag("id", `urn:uuid:${id}`),
    tag("title", title),
    tag("updated", updatedAt(work)),
    ...authors.map((author) => `<author>${tag("name", author)}</author>`),
    tag("dc:language", language),
    ...[...genres, ...tags].map(
      (label) => `<category term="${escapeXml(label)}" label="${escapeXml(label)}"/>`,
    ),
    ...(synopsis ? [`<summary type="text">${escapeXml(synopsis)}</summary>`] : []),
    ...(coverAssetId
      ? [
          link({ rel: "http://opds-spec.org/image", href: `${base}/cover`, type: "image/jpeg" }),
          link({
            rel: "http://opds-spec.org/image/thumbnail",
            href: `${base}/thumbnail`,
            type: "image/jpeg",
          }),
        ]
      : []),
    ...files.map(link),
    "</entry>",
  ].join("");
}

export const writeSearch = (name: string, label: string) =>
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">',
    tag("ShortName", name.slice(0, 16)),
    tag("Description", label),
    "<InputEncoding>UTF-8</InputEncoding>",
    `<Url type="${ACQUISITION}" template="/opds/search?q={searchTerms}"/>`,
    "</OpenSearchDescription>",
  ].join("\n");
