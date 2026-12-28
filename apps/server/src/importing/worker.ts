import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReadChapter } from "@app/api-contract";
import {
  type ImportErrorCode,
  type ImportedChapter,
  ImportRefusal,
  openArchive,
  type ReadUnit,
  readTree,
  splitByPattern,
} from "@app/importers";
import { describeChapter } from "./describe.ts";
import { LooseFiles, readChapter, type StagedUnit, writeChapters } from "./staging.ts";

export type SentFile = { position: number; name: string; path: string; size: number };

export type Task =
  /** Reads a ZIP, or the files that were sent one by one, and leaves its units in folders with their number. */
  | { type: "read"; folder: string; first: number; files: SentFile[]; isArchive: boolean }
  | { type: "split"; folder: string; chapters: number; pattern: string };

export type Results = {
  read: StagedUnit[];
  split: { chapters: ReadChapter[]; matches: number };
};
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

const reply = (message: Reply) => process.send?.(message);
// Without the server there is nobody to read for.
process.on("disconnect", () => process.exit());

const run = (task: Task) => (task.type === "read" ? read(task) : split(task));

async function read({ folder, first, files, isArchive }: Extract<Task, { type: "read" }>) {
  const [file] = files;
  if (!isArchive) return save(await readTree(new LooseFiles(files), ""), null);
  const archive = await openArchive(file!.path);
  try {
    return await save(await readTree(archive, file!.name), file!.position);
  } finally {
    archive.close();
  }

  async function save(units: ReadUnit[], position: number | null): Promise<StagedUnit[]> {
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
      const embedded: Record<string, string> = {};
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
