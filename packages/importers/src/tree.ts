import { mapMedia } from "@app/content";
import { chapterFilesInOrder } from "./chapter-files.ts";
import { readComic } from "./comic.ts";
import { readDocx } from "./docx.ts";
import { readEpub } from "./epub/index.ts";
import { readHtml } from "./html/index.ts";
import type { FileTree, ImportedChapter, ImportedWork } from "./imported.ts";
import { guessLanguage } from "./language.ts";
import { parseChapters } from "./markdown.ts";
import { mediaKind, videoCompanions } from "./media-path.ts";
import { type ImportErrorCode, ImportRefusal } from "./refusal.ts";
import { findChapters, splitAt } from "./split.ts";
import { decode, readText, titleFromFile } from "./text.ts";
import type { ImportWarning } from "./warnings.ts";
import { parseWork } from "./work.ts";
import { readManifest, readWorkPackage, withKnownMedia } from "./work-package.ts";

/** What came out of one file, or of the files that make a work together. */
export type ReadUnit = { name: string } & ({ work: ImportedWork } | { error: ImportErrorCode });

/** Known, and not read by this part of the app. */
const unsupported = /\.(?:pdf|cb[zr7t]|mobi|azw3?|kfx|fb2|docm?|docx|odt|rtf|pages|epub|zip|rar|7z)$/i;

/** Reads everything that there is in some files. One that fails does not stop the others. */
export async function readTree(files: FileTree, name: string): Promise<ReadUnit[]> {
  const units: ReadUnit[] = [];
  const add = async (unit: string, read: () => Promise<ImportedWork>) => {
    try {
      units.push({ name: unit, work: await read() });
    } catch (error) {
      if (!(error instanceof ImportRefusal)) throw error;
      units.push({ name: unit, error: error.code });
    }
  };
  const manifest = await readManifest(files);
  if (manifest) await add(name, () => readWorkPackage(files, manifest));
  else if (files.has("META-INF/container.xml")) await add(name, () => readEpub(files));
  else if (files.has("word/document.xml")) await add(name, () => readDocx(files, name));
  else if (isComic(files, name)) await add(name, () => readComic(files, name));
  else {
    for (const group of markdownGroups(files.paths)) {
      await add(group.name || name || group.files[0]!, () => readMarkdown(files, group, name));
    }
    const pages = files.paths.filter((path) => /\.x?html?$/i.test(path));
    if (pages.length > 0) {
      const unit = pages.length === 1 ? pages[0]! : name || folderOf(pages[0]!) || pages[0]!;
      await add(unit, () => readPages(files, pages, unit));
    }
    for (const path of files.paths) {
      if (/\.(?:txt|text)$/i.test(path)) await add(path, async () => readText(await files.read(path), path));
      else if (unsupported.test(path)) units.push({ name: path, error: "import.unsupported" });
    }
  }
  const hasPictures = files.paths.some((path) => mediaKind(path) === "image");
  if (hasPictures && units.length === 0) await add(name, () => readComic(files, name));
  return units.length > 0 ? units : [{ name, error: "import.nothing" }];
}

/** Among its pages there can be a text of whoever scanned them. */
const isComic = (files: FileTree, name: string) =>
  /\.cbz$/i.test(name) || files.paths.some((path) => /(?:^|\/)ComicInfo\.xml$/i.test(path));
const folderOf = (path: string) => path.split("/").slice(0, -1).join("/");
const inFolder = (folder: string, file: string) => (folder ? `${folder}/${file}` : file);

type Group = { folder: string; name: string; files: string[]; data: string | null };

/** Folders with data are works. The Markdown of any other folder next to them are notes of their author. */
function markdownGroups(paths: readonly string[]): Group[] {
  const folders = new Map<string, string[]>();
  for (const path of paths) {
    if (!/\.(?:md|markdown)$/i.test(path)) continue;
    const folder = folderOf(path);
    folders.set(folder, [...(folders.get(folder) ?? []), path.slice(folder ? folder.length + 1 : 0)]);
  }
  const groups = [...folders].map(([folder, own]): Group => {
    const data = inFolder(folder, "work.yaml");
    const isWork = paths.includes(data);
    const files = chapterFilesInOrder(own.map((file) => file.replace(/\.markdown$/i, ".md")));
    const real = (file: string) => own.find((name) => name.replace(/\.markdown$/i, ".md") === file)!;
    return {
      folder,
      name: files.length === 1 && !isWork ? inFolder(folder, real(files[0]!.file)) : folder,
      files: files.map(({ file }) => inFolder(folder, real(file))),
      data: isWork ? data : null,
    };
  });
  const works = groups.filter((group) => group.data !== null);
  return works.length > 0 ? works : groups;
}

async function readMarkdown(
  files: FileTree,
  { folder, files: own, data }: Group,
  name: string,
): Promise<ImportedWork> {
  const { work, warnings } = data
    ? parseWork((await files.read(data)).toString("utf8"))
    : { work: {}, warnings: [] as ImportWarning[] };
  const chapters: ImportedChapter[] = [];
  for (const path of own) {
    const parsed = parseChapters(decode(await files.read(path)));
    for (const chapter of parsed) {
      const document = mapMedia(chapter.document, (media) => {
        const src = inFolder(folder, media.src);
        if (media.kind !== "video") return { ...media, src };
        const { posters, captions } = videoCompanions(src);
        const poster = posters.find((file) => files.has(file));
        return { ...media, src, ...(poster ? { poster } : {}), ...(files.has(captions) ? { captions } : {}) };
      });
      // What only matters while writing, such as a picture without its description, is not told here.
      warnings.push(
        ...chapter.warnings.filter(({ code }) => /remote|outsideWork|unknownType|unknownBlock/.test(code)),
      );
      const title =
        chapter.title ?? (own.length > 1 && parsed.length === 1 ? titleFromFile(path, true) || null : null);
      chapters.push({ title, document: withKnownMedia(document, files, warnings) });
    }
  }
  if (chapters.every(({ title, document }) => title === null && document.blocks.length === 0)) {
    throw new ImportRefusal("import.nothing");
  }
  const guessed = data ? undefined : guessLanguage(JSON.stringify(chapters.slice(0, 5)));
  const only = chapters.length === 1 ? chapters[0]!.title : null;
  const title = work.title ?? only ?? titleFromFile(own.length === 1 && !data ? own[0]! : folder || name);
  return {
    format: "markdown",
    work: { ...work, ...(title ? { title } : {}), ...(guessed ? { language: guessed } : {}) },
    cover: files.paths.find((path) => isCover(folder, path)) ?? null,
    chapters,
    warnings,
    embedded: new Map(),
  };
}

const isCover = (folder: string, path: string) =>
  folderOf(path) === folder &&
  /(?:^|\/)(?:cover|portada)\.[a-z0-9]+$/i.test(path) &&
  mediaKind(path) === "image";

async function readPages(files: FileTree, paths: string[], name: string): Promise<ImportedWork> {
  const styles = new Map<string, string>();
  for (const path of files.paths) {
    if (/\.css$/i.test(path)) styles.set(path, (await files.read(path)).toString("utf8"));
  }
  const embedded = new Map<string, Buffer>();
  const read = async (path: string) => {
    const page = readHtml(decodePage(await files.read(path)), {
      path,
      has: (file) => files.has(file),
      css: (file) => styles.get(file),
    });
    const names = new Map<string, string>();
    for (const [own, data] of page.embedded) {
      const next = `embedded/${embedded.size + 1}.${own.split(".").at(-1)}`;
      embedded.set(next, data);
      names.set(own, next);
    }
    const document = mapMedia(page.document, (media) => ({
      ...media,
      src: names.get(media.src) ?? media.src,
    }));
    return { ...page, path, document };
  };
  const pages: Awaited<ReturnType<typeof read>>[] = [];
  for (const path of paths) pages.push(await read(path));

  const index =
    pages.length > 1 ? pages.find(({ path }) => /(?:^|\/)index\.x?html?$/i.test(path)) : undefined;
  const listed = index?.pages.filter((path) => path !== index.path && paths.includes(path)) ?? [];
  const isListed = listed.length > 1 && listed.length >= (pages.length - 1) / 2;
  const ordered = isListed
    ? [...new Set(listed)].map((path) => pages.find((page) => page.path === path)!)
    : pages.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));

  const folder = folderOf(paths[0]!);
  const known = inFolder(folder, "work.yaml");
  const data = files.has(known) ? parseWork((await files.read(known)).toString("utf8")) : null;
  const [only] = ordered;
  // With its data next to it, whoever made it already said which are its chapters.
  const starts = ordered.length === 1 && !data ? findChapters(only!.document.blocks) : [];
  const chapters: ImportedChapter[] =
    starts.length > 0
      ? splitAt(only!.document, starts)
      : ordered.map(({ title, document }) => ({ title, document }));
  if (chapters.every(({ document }) => document.blocks.length === 0))
    throw new ImportRefusal("import.nothing");
  const language =
    pages
      .find((page) => page.language)
      ?.language?.toLowerCase()
      .split("-")[0] ?? guessLanguage(JSON.stringify(chapters.slice(0, 5)));
  const title = (index ?? (ordered.length === 1 ? only : undefined))?.pageTitle ?? titleFromFile(name);
  return {
    format: "html",
    work: data
      ? { ...data.work, title: data.work.title ?? title }
      : { title, ...(language ? { language } : {}) },
    cover: files.paths.find((path) => isCover(folder, path)) ?? null,
    chapters,
    warnings: [
      ...(data?.warnings ?? []),
      ...ordered.flatMap((page) => page.warnings.filter(({ code }) => !code.startsWith("chapter."))),
    ],
    embedded,
  };
}

/** A page says its encoding inside, in letters that are the same in all of them. */
function decodePage(data: Buffer): string {
  const label = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(
    data.subarray(0, 4096).toString("latin1"),
  )?.[1];
  if (label && !/^utf-?8$/i.test(label)) {
    try {
      return new TextDecoder(label).decode(data);
    } catch {
      // One that nobody knows.
    }
  }
  return decode(data);
}
