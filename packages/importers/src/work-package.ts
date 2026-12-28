import { type Block, type ContentDocument, documentMedia, documentSchema } from "@app/content";
import type { FileTree, ImportedChapter, ImportedWork } from "./imported.ts";
import { ImportRefusal } from "./refusal.ts";
import type { ImportWarning } from "./warnings.ts";
import { readFields } from "./work.ts";

export const PACKAGE_TYPE = "work-package";
const PACKAGE_VERSION = 1;

type Manifest = { version?: unknown; work?: unknown; cover?: unknown; chapters?: unknown };

/** The manifest of a full copy of a work, or null when it is any other JSON file. */
export async function readManifest(files: FileTree): Promise<Manifest | null> {
  if (!files.has("manifest.json")) return null;
  try {
    const manifest = JSON.parse((await files.read("manifest.json")).toString("utf8"));
    return manifest?.type === PACKAGE_TYPE ? manifest : null;
  } catch {
    return null;
  }
}

/** What the app itself saved, read with the same care as if someone else had written it. */
export async function readWorkPackage(files: FileTree, manifest: Manifest): Promise<ImportedWork> {
  if (typeof manifest.version !== "number" || manifest.version > PACKAGE_VERSION) {
    throw new ImportRefusal("import.unsupported");
  }
  const list = Array.isArray(manifest.chapters) ? (manifest.chapters as Record<string, unknown>[]) : [];
  const warnings: ImportWarning[] = [];
  const chapters: ImportedChapter[] = [];
  for (const { title, file } of list) {
    if (typeof file !== "string" || !files.has(file)) throw new ImportRefusal("import.damaged");
    const document = parseDocument((await files.read(file)).toString("utf8"));
    chapters.push({
      title: typeof title === "string" && title.trim() ? title : null,
      document: withKnownMedia(document, files, warnings),
    });
  }
  if (chapters.length === 0) throw new ImportRefusal("import.nothing");
  const { work, warnings: invalid } = readFields(manifest.work);
  const { cover } = manifest;
  return {
    format: "package",
    work,
    cover: typeof cover === "string" && files.has(cover) ? cover : null,
    chapters,
    warnings: [...invalid, ...warnings],
    embedded: new Map(),
  };
}

function parseDocument(source: string): ContentDocument {
  try {
    return documentSchema.parse(JSON.parse(source));
  } catch (error) {
    throw new ImportRefusal("import.damaged", error);
  }
}

/** Leaves out the media whose file did not come. */
export function withKnownMedia(
  document: ContentDocument,
  files: Pick<FileTree, "has">,
  warnings: ImportWarning[],
): ContentDocument {
  const missing = new Set(documentMedia(document).flatMap(({ src }) => (files.has(src) ? [] : [src])));
  if (missing.size === 0) return document;
  for (const src of missing) warnings.push({ code: "media.notFound", detail: src });
  const clean = (blocks: readonly Block[]): Block[] =>
    blocks.flatMap((block): Block[] => {
      switch (block.type) {
        case "media":
          return missing.has(block.media.src) ? [] : [block];
        case "gallery": {
          const items = block.items.filter((item) => !missing.has(item.src));
          return items.length > 0 ? [{ ...block, items }] : [];
        }
        case "quote":
        case "callout":
          return [{ ...block, blocks: clean(block.blocks) }];
        case "list":
          return [{ ...block, items: block.items.map(clean) }];
        default:
          return [block];
      }
    });
  return {
    ...document,
    blocks: clean(document.blocks),
    footnotes: document.footnotes.map((note) => ({ ...note, blocks: clean(note.blocks) })),
  };
}
