import { createReadStream } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Readable } from "node:stream";
import type { ErrorCode, ImportUnit } from "@app/api-contract";
import { type FileTree, type ImportedChapter, ImportRefusal, openArchive } from "@app/importers";

/** What is kept of a unit while it is reviewed. Its chapters are in files next to it. */
export type StagedUnit = Omit<ImportUnit, "hasCover" | "duplicates" | "error"> & {
  error: ErrorCode | null;
  /** Number of its folder. Its place among the others is another one. */
  folder: number;
  /** File that it came out of, when it was a ZIP. Otherwise its paths are the names of the files sent. */
  archive: number | null;
  cover: string | null;
  /** Files that came written inside a page: the path that the chapters use, and the name they have here. */
  embedded: Record<string, string>;
};

export type StagedFile = { position: number; name: string; size: number };

/** A single text never takes as much. */
const MAX_TEXT = 64 * 1024 ** 2;

/** Folder of one import. Nothing in it is part of the library. */
export class Staging {
  readonly folder: string;

  constructor(folder: string) {
    this.folder = folder;
  }

  file = (position: number) => join(this.folder, "files", String(position));
  unit = ({ folder }: Pick<StagedUnit, "folder">) => join(this.folder, "units", String(folder));

  async units(): Promise<StagedUnit[]> {
    return JSON.parse(await readFile(join(this.folder, "units.json"), "utf8")) as StagedUnit[];
  }

  async saveUnits(units: readonly StagedUnit[]) {
    const path = join(this.folder, "units.json");
    await writeFile(`${path}.partial`, JSON.stringify(units));
    await rename(`${path}.partial`, path);
  }

  /** As it is after dividing the unit with a pattern, if it was. */
  async chapter(unit: StagedUnit, chapter: number): Promise<ImportedChapter> {
    return readChapter(this.unit(unit), chapter, unit.pattern !== null);
  }

  /** The chapters that the file had, while others made with a pattern take their place. */
  async original(unit: StagedUnit): Promise<StagedUnit["chapters"] | null> {
    const text = await readFile(join(this.unit(unit), "original.json"), "utf8").catch(() => null);
    return text === null ? null : (JSON.parse(text) as StagedUnit["chapters"]);
  }

  keepOriginal = (unit: StagedUnit) =>
    writeFile(join(this.unit(unit), "original.json"), JSON.stringify(unit.chapters));

  /** The files that a unit takes its media from. Close it at the end. */
  async source(unit: StagedUnit, files: readonly StagedFile[]) {
    const { archive, embedded } = unit;
    const inside = (path: string) =>
      Object.hasOwn(embedded, path) ? createReadStream(join(this.unit(unit), embedded[path]!)) : null;
    if (archive === null) {
      const byName = new Map(files.map((file) => [file.name.toLowerCase(), file]));
      return {
        open: async (path: string): Promise<Readable | null> => {
          const file = byName.get(path.toLowerCase());
          return inside(path) ?? (file ? createReadStream(this.file(file.position)) : null);
        },
        close: () => {},
      };
    }
    const zip = await openArchive(this.file(archive));
    return {
      open: async (path: string): Promise<Readable | null> =>
        inside(path) ?? (zip.has(path) ? zip.stream(path) : null),
      close: () => zip.close(),
    };
  }

  remove = () => rm(this.folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

const chapterFile = (index: number, isDivided: boolean) => `${isDivided ? "part" : "chapter"}-${index}.json`;

export async function readChapter(
  folder: string,
  index: number,
  isDivided: boolean,
): Promise<ImportedChapter> {
  return JSON.parse(await readFile(join(folder, chapterFile(index, isDivided)), "utf8")) as ImportedChapter;
}

export async function writeChapters(
  folder: string,
  chapters: readonly ImportedChapter[],
  isDivided: boolean,
) {
  await mkdir(folder, { recursive: true });
  for (const [index, chapter] of chapters.entries()) {
    await writeFile(join(folder, chapterFile(index, isDivided)), JSON.stringify(chapter));
  }
}

/** The files that were sent one by one, as if they were still in their folder. */
export class LooseFiles implements FileTree {
  readonly paths: readonly string[];
  private readonly files: Map<string, { path: string; size: number }>;

  constructor(files: readonly { name: string; path: string; size: number }[]) {
    this.paths = files.map(({ name }) => name);
    this.files = new Map(files.map(({ name, path, size }) => [name.toLowerCase(), { path, size }]));
  }

  has = (path: string) => this.files.has(path.toLowerCase());

  async read(path: string): Promise<Buffer> {
    const file = this.files.get(path.toLowerCase());
    if (!file) throw new ImportRefusal("import.damaged");
    if (file.size > MAX_TEXT) throw new ImportRefusal("import.tooLarge");
    return readFile(file.path);
  }
}
