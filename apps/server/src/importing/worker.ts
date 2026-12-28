import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReadChapter } from "@app/api-contract";
import {
  type ImportErrorCode,
  type ImportedChapter,
  ImportRefusal,
  type KeepPage,
  openArchive,
  type ReadUnit,
  readPdf,
  readTree,
  splitByPattern,
} from "@app/importers";
import sharp from "sharp";
import { describeChapter } from "./describe.ts";
import { LooseFiles, readChapter, type StagedUnit, writeChapters } from "./staging.ts";

export type SentFile = { position: number; name: string; path: string; size: number };

/** What the files are inside of. What is loose was sent one by one. */
export type Container = "zip" | "pdf" | "loose";

export type Task =
  /** Reads a file, or the ones that were sent one by one, and leaves its units in folders with their number. */
  | { type: "read"; folder: string; first: number; files: SentFile[]; container: Container }
  | { type: "split"; folder: string; chapters: number; pattern: string };

export type Results = {
  read: StagedUnit[];
  split: { chapters: ReadChapter[]; matches: number };
};
/** Part that is done, from 0 to 1. Whoever waits knows that it is not stuck. */
export type Notice = { progress: number };
export type Reply = { result: Results[Task["type"]] } | { refused: ImportErrorCode } | { failed: string };

process.on("message", (task) => {
  run(task as Task).then(
    (result) => reply({ result }),
    (error: unknown) =>
      reply(
        error instanceof ImportRefusal
          ? { refused: error.code }
          : { failed: error instanceof Error ? (error.stack ?? error.message) : String(error) },
      ),
  );
});

const reply = (message: Reply | Notice) => process.send?.(message);
// Without the server there is nobody to read for.
process.on("disconnect", () => process.exit());

const run = (task: Task) => (task.type === "read" ? read(task) : split(task));

async function read({ folder, first, files, container }: Extract<Task, { type: "read" }>) {
  const [file] = files;
  if (container === "loose") return save(await readTree(new LooseFiles(files), ""), null);
  if (container === "pdf") {
    const pages = new PageFolder(join(folder, String(first)));
    const work = await readPdf(await readFile(file!.path), file!.name, pages.keep);
    return save([{ name: file!.name, work }], null, await pages.finish());
  }
  const archive = await openArchive(file!.path);
  try {
    return await save(await readTree(archive, file!.name), file!.position);
  } finally {
    archive.close();
  }

  async function save(units: ReadUnit[], position: number | null, kept = {}): Promise<StagedUnit[]> {
    const saved: StagedUnit[] = [];
    for (const [index, unit] of units.entries()) {
      const place = join(folder, String(first + index));
      const base = {
        name: unit.name || file!.name,
        archive: position,
        folder: first + index,
        pattern: null,
        matches: 0,
        embedded: {},
      };
      if ("error" in unit) {
        const nothing = { format: null, work: {}, cover: null, chapters: [], warnings: [] };
        saved.push({ ...base, ...nothing, error: unit.error });
        continue;
      }
      const { format, work, cover, chapters, warnings } = unit.work;
      await writeChapters(place, chapters, false);
      const embedded: Record<string, string> = { ...kept };
      for (const [path, data] of unit.work.embedded) {
        const name = `embedded-${Object.keys(embedded).length}`;
        await writeFile(join(place, name), data);
        embedded[path] = name;
      }
      const { title, ...known } = work;
      saved.push({
        ...base,
        error: null,
        format,
        work: { ...known, ...(title ? { title } : {}) },
        cover,
        chapters: chapters.map(describeChapter),
        warnings,
        embedded,
      });
    }
    return saved;
  }
}

/** How many are written at the same time. A page without compressing takes some 15 MB. */
const AT_ONCE = 4;

/** Pages that are drawn one by one, and written as pictures next to the chapters of their unit. */
class PageFolder {
  private readonly folder: string;
  private readonly names: Record<string, string> = {};
  private readonly writing = new Set<Promise<void>>();

  constructor(folder: string) {
    this.folder = folder;
  }

  keep: KeepPage = async (path, page, progress) => {
    await mkdir(this.folder, { recursive: true });
    const name = `embedded-${Object.keys(this.names).length}`;
    this.names[path] = name;
    while (this.writing.size >= AT_ONCE) await Promise.race(this.writing);
    const { width, height, data } = page;
    const done = sharp(data, { raw: { width, height, channels: 4 } })
      .removeAlpha()
      .webp({ quality: 90, smartSubsample: true })
      .toFile(join(this.folder, name))
      .then(() => {});
    // An error is told to whoever waits for it, at the latest at the end.
    const own = done.finally(() => this.writing.delete(own));
    own.catch(() => {});
    this.writing.add(own);
    reply({ progress });
  };

  async finish() {
    await Promise.all(this.writing);
    return this.names;
  }
}

async function split({ folder, chapters: count, pattern }: Extract<Task, { type: "split" }>) {
  const chapters: ImportedChapter[] = [];
  for (let index = 0; index < count; index++) chapters.push(await readChapter(folder, index, false));
  const parts = splitByPattern(chapters, pattern);
  await writeChapters(folder, parts, true);
  // What there is before the first one has no title.
  return {
    chapters: parts.map(describeChapter),
    matches: parts.filter(({ title }) => title !== null).length,
  };
}
