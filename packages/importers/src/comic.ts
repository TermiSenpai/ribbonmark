import { type Block, CONTENT_VERSION, usualReading } from "@app/content";
import type { FileTree, ImportedChapter, ImportedWork } from "./imported.ts";
import { mediaKind } from "./media-path.ts";
import { ImportRefusal } from "./refusal.ts";
import { titleFromFile } from "./text.ts";
import type { WorkMetadata } from "./work.ts";
import { attribute, childrenOf, elements, elementText, parseXml } from "./xml.ts";

const names = new Intl.Collator(undefined, { numeric: true });
const folderOf = (path: string) => path.split("/").slice(0, -1).join("/");
const isCover = (path: string) => /(?:^|\/)(?:cover|portada|folder)\.[a-z0-9]+$/i.test(path);

/** Pictures on their own: the pages of a comic. Each folder is a chapter. */
export async function readComic(files: FileTree, name: string): Promise<ImportedWork> {
  const pictures = files.paths
    .filter((path) => mediaKind(path) === "image")
    .sort(
      (a, b) => names.compare(folderOf(a), folderOf(b)) || +isCover(b) - +isCover(a) || names.compare(a, b),
    );
  if (pictures.length === 0) throw new ImportRefusal("import.nothing");
  const about = await readInfo(files);

  const folders = Map.groupBy(pictures, folderOf);
  // Beside the folders of the chapters, the cover is of the whole work and not a page.
  for (const [folder, [only, ...others]] of folders) {
    if (folders.size > 1 && only && others.length === 0 && isCover(only)) folders.delete(folder);
  }
  const pages = [...folders.values()].flat();
  let chapters: ImportedChapter[];
  if (about.starts.size > 0) {
    chapters = [];
    pages.forEach((path, index) => {
      const title = about.starts.get(pictures.indexOf(path));
      if (title !== undefined || index === 0) chapters.push(chapterOf(title ?? null, []));
      chapters.at(-1)!.document.blocks.push(pageOf(path, index));
    });
  } else {
    chapters = [...folders].map(([folder, own]) =>
      chapterOf(
        folders.size > 1 ? titleFromFile(`${folder}/`.split("/").at(-2)!) || null : about.chapter,
        own,
      ),
    );
  }

  const { kind = "comic" } = about.work;
  return {
    format: "comic",
    work: { title: titleFromFile(name), kind, ...usualReading(kind), ...about.work },
    cover: pictures[about.cover ?? -1] ?? pictures.find(isCover) ?? pages[0] ?? null,
    chapters,
    warnings: [],
    embedded: new Map(),
  };
}

const pageOf = (src: string, index: number): Block => ({
  id: `p${index + 1}`,
  type: "media",
  media: { kind: "image", src, alt: "" },
});

const chapterOf = (title: string | null, pages: string[]): ImportedChapter => ({
  title,
  document: { version: CONTENT_VERSION, blocks: pages.map(pageOf), footnotes: [] },
});

type Info = {
  work: Partial<WorkMetadata>;
  chapter: string | null;
  /** Places among all the pictures, from 0. */
  cover?: number;
  starts: Map<number, string>;
};

/** `ComicInfo.xml`, where the programs of comics write what they know. */
async function readInfo(files: FileTree): Promise<Info> {
  const path = files.paths.find((own) => /(?:^|\/)ComicInfo\.xml$/i.test(own));
  const starts = new Map<number, string>();
  if (!path) return { work: {}, chapter: null, starts };
  const [root] = childrenOf(parseXml((await files.read(path)).toString("utf8")), "ComicInfo");
  if (!root) return { work: {}, chapter: null, starts };
  const text = (name: string) => elementText(childrenOf(root, name)[0]);
  const list = (...fields: string[]) => [
    ...new Set(
      fields
        .flatMap((name) => text(name).split(","))
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ];

  let cover: number | undefined;
  for (const page of elements(root, "Page")) {
    const index = Number.parseInt(attribute(page, "Image") ?? "", 10);
    if (Number.isNaN(index)) continue;
    const start = attribute(page, "Bookmark")?.trim();
    if (start) starts.set(index, start);
    if (attribute(page, "Type") === "FrontCover") cover ??= index;
  }

  const [series, title, number] = [text("Series"), text("Title"), text("Number")];
  const [authors, genres, tags] = [list("Writer", "Penciller"), list("Genre"), list("Tags")];
  const language = text("LanguageISO").toLowerCase().split("-")[0];
  const year = Number(text("Year"));
  const age = /\d+/.exec(text("AgeRating"))?.[0] ?? (text("AgeRating") === "Teen" ? "13" : undefined);
  const manga = text("Manga");
  const isManga = /^yes/i.test(manga);
  const synopsis = childrenOf(root, "Summary")[0];
  // The first one says nothing new with its number, and the others keep it to be put in order.
  const chapter = number && number !== "1" ? [number, title].filter(Boolean).join(". ") : title;
  return {
    work: {
      ...(series || title ? { title: series || title } : {}),
      ...(isManga ? { kind: "manga", ...usualReading("manga") } : {}),
      ...(/^yes$/i.test(manga) ? { readingDirection: "ltr" } : {}),
      ...(authors.length > 0 ? { authors } : {}),
      ...(genres.length > 0 ? { genres } : {}),
      ...(tags.length > 0 ? { tags } : {}),
      ...(language ? { language } : {}),
      ...(synopsis ? { synopsis: elementText(synopsis) } : {}),
      ...(year > 0 ? { year } : {}),
      ...(age ? { ageRating: age } : {}),
    },
    chapter: (series ? chapter : null) || null,
    ...(cover === undefined ? {} : { cover }),
    starts,
  };
}
