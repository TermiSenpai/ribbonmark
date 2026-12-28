import type { Document, Element } from "domhandler";
import { Page, textOf } from "../html/page.ts";
import type { FileTree } from "../imported.ts";
import { linkedPath } from "../media-path.ts";
import { ImportRefusal } from "../refusal.ts";
import { readFields, type WorkMetadata } from "../work.ts";
import { attribute, childrenOf, elements, elementText, parseXml } from "../xml.ts";

export type ManifestItem = { id: string; path: string; type: string; properties: string[] };

export type BookPackage = {
  metadata: Partial<WorkMetadata>;
  items: Map<string, ManifestItem>;
  /** Pages in the order they are read. */
  spine: ManifestItem[];
  navigation: ManifestItem | null;
  ncx: ManifestItem | null;
  /** The picture, or null. */
  cover: string | null;
  isFixed: boolean;
  isRightToLeft: boolean;
};

/** Ways to hide a font so that it is not copied out of the book. The text is not locked. */
const fontAlgorithms = new Set(["http://www.idpf.org/2008/embedding", "http://ns.adobe.com/pdf/enc#RC"]);

export async function readPackage(files: FileTree): Promise<BookPackage> {
  await refuseProtected(files);
  const container = await text(files, "META-INF/container.xml");
  const root = container && elements(parseXml(container), "rootfile")[0];
  const path = root ? linkedPath("", attribute(root, "full-path") ?? "") : null;
  const source = path ? await text(files, path) : null;
  if (!path || source === null) throw new ImportRefusal("import.damaged");

  const document = parseXml(source);
  const items = new Map<string, ManifestItem>();
  for (const item of elements(document, "item")) {
    const id = attribute(item, "id");
    const target = linkedPath(path, attribute(item, "href") ?? "");
    if (!id || !target) continue;
    items.set(id, {
      id,
      path: target,
      type: attribute(item, "media-type") ?? "",
      properties: (attribute(item, "properties") ?? "").split(/\s+/),
    });
  }
  const spineElement = elements(document, "spine")[0];
  const spine = (spineElement ? childrenOf(spineElement, "itemref") : []).flatMap((reference) => {
    const item = items.get(attribute(reference, "idref") ?? "");
    return item && /html/i.test(item.type) && files.has(item.path) ? [item] : [];
  });
  const all = [...items.values()];
  const metas = elements(document, "meta");
  return {
    metadata: readMetadata(document, metas),
    items,
    spine,
    navigation: all.find(({ properties }) => properties.includes("nav")) ?? null,
    ncx:
      items.get(spineElement?.attribs.toc ?? "") ??
      all.find(({ type }) => type === "application/x-dtbncx+xml") ??
      null,
    isRightToLeft: spineElement?.attribs["page-progression-direction"] === "rtl",
    cover: await findCover(files, path, document, metas, all),
    isFixed: metas.some(
      (meta) =>
        (attribute(meta, "property") === "rendition:layout" && elementText(meta) === "pre-paginated") ||
        (attribute(meta, "name") === "fixed-layout" && attribute(meta, "content") === "true"),
    ),
  };
}

/** Nothing here tries to open what is locked: a book with DRM is refused. */
async function refuseProtected(files: FileTree) {
  const encryption = await text(files, "META-INF/encryption.xml");
  if (encryption === null) return;
  const methods = elements(parseXml(encryption), "EncryptedData").map(
    (data) => childrenOf(data, "EncryptionMethod")[0]?.attribs.Algorithm,
  );
  if (methods.some((method) => !fontAlgorithms.has(method ?? "")))
    throw new ImportRefusal("import.protected");
}

async function text(files: FileTree, path: string): Promise<string | null> {
  return files.has(path) ? (await files.read(path)).toString("utf8") : null;
}

function readMetadata(document: Document, metas: Element[]): Partial<WorkMetadata> {
  // What this app wrote when it exported the work: everything, not only what a book can say.
  const own = metas.find((meta) => attribute(meta, "name") === "work-data");
  if (own) {
    try {
      return readFields(JSON.parse(attribute(own, "content") ?? "")).work;
    } catch {
      // The rest of the file says the most important.
    }
  }
  const container = elements(document, "metadata")[0];
  const values = (name: string) =>
    container
      ? elements(container, name).filter((element) => element.name.includes(":") || name !== "title")
      : [];
  const refined = (element: Element, property: string) => {
    const id = attribute(element, "id");
    const meta = metas.find(
      (other) => id && attribute(other, "refines") === `#${id}` && attribute(other, "property") === property,
    );
    return elementText(meta);
  };
  const named = (name: string) => {
    const meta = metas.find((other) => attribute(other, "name") === name);
    return meta ? (attribute(meta, "content") ?? "").trim() : "";
  };

  const result: Partial<WorkMetadata> = {};
  const title = elementText(values("title")[0]);
  if (title) result.title = title;
  const authors = values("creator")
    .filter((creator) => ["", "aut"].includes(attribute(creator, "role") ?? refined(creator, "role")))
    .map(elementText)
    .filter(Boolean);
  if (authors.length > 0) result.authors = [...new Set(authors)];
  const language = elementText(values("language")[0]).toLowerCase().split(/[-_]/)[0]!;
  if (/^[a-z]{2,3}$/.test(language) && language !== "und") result.language = language;
  const synopsis = plainDescription(values("description")[0]);
  if (synopsis) result.synopsis = synopsis;
  const tags = [...new Set(values("subject").map(elementText).filter(Boolean))].slice(0, 30);
  if (tags.length > 0) result.tags = tags;
  const year = Number(/^\d{4}/.exec(elementText(values("date")[0]))?.[0]);
  if (year > 1000) result.year = year;
  const collection = metas.find((meta) => attribute(meta, "property") === "belongs-to-collection");
  const series = collection ? elementText(collection) : named("calibre:series");
  if (series) {
    result.series = series;
    const place = collection ? refined(collection, "group-position") : named("calibre:series_index");
    if (place && Number.isFinite(Number(place))) result.seriesNumber = Number(place);
  }
  return result;
}

/** Shops write it as a page inside of the text. */
function plainDescription(element: Element | undefined): string {
  if (!element) return "";
  const source = textOf(element).replace(/<\/(?:p|div|h\d|li)>|<br\s*\/?>/gi, "\n\n");
  return textOf(new Page(source, "").root)
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}

async function findCover(
  files: FileTree,
  packagePath: string,
  document: Document,
  metas: Element[],
  items: ManifestItem[],
): Promise<string | null> {
  const isPicture = (item: ManifestItem | undefined) =>
    item?.type.startsWith("image/") && files.has(item.path);
  const named = metas.find((meta) => attribute(meta, "name") === "cover");
  const id = named && attribute(named, "content");
  const candidates = [
    items.find(({ properties }) => properties.includes("cover-image")),
    items.find((item) => item.id === id),
    items.find((item) => /cover/i.test(item.id) && item.type.startsWith("image/")),
  ];
  const direct = candidates.find(isPicture);
  if (direct) return direct.path;
  const guide = elements(document, "reference").find((reference) => attribute(reference, "type") === "cover");
  const target = guide && linkedPath(packagePath, attribute(guide, "href") ?? "");
  if (!target) return null;
  if (/\.(?:jpe?g|png|webp|gif)$/i.test(target)) return files.has(target) ? target : null;
  const page = await text(files, target);
  const image = /<(?:img|image)\b[^>]*?(?:src|href)="([^"]+)"/i.exec(page ?? "")?.[1];
  const picture = image ? linkedPath(target, image) : null;
  return picture && files.has(picture) ? picture : null;
}
