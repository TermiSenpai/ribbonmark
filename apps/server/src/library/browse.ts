import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import type { FolderList } from "@app/api-contract";
import { chapterFilesInOrder } from "@app/importers";
import { Refusal } from "../refusal.ts";

/** Folders of the system, that nobody writes in. */
const HIDDEN = /^(?:\.|\$|System Volume Information$|Recovery$)/;

/** The folders inside one, to choose where a work is. Without a path, where to begin. */
export async function browseFolders(path?: string): Promise<FolderList> {
  if (path === undefined) {
    const start = [homedir(), ...(await disks())];
    const folders = start.map((folder) => ({ name: basename(folder) || folder, path: folder, chapters: 0 }));
    return { path: null, parent: null, folders };
  }
  if (!isAbsolute(path)) throw new Refusal("folder.notFound");
  const here = resolve(path);
  const names = await subfolders(here);
  if (!names) throw new Refusal("folder.notFound");
  const parent = dirname(here);
  const folders = await Promise.all(
    names.map(async (name) => ({
      name,
      path: join(here, name),
      chapters: await countChapters(join(here, name)),
    })),
  );
  return { path: here, parent: parent === here ? null : parent, folders };
}

/** Null when the folder cannot be read. */
export async function subfolders(path: string): Promise<string[] | null> {
  try {
    return (await readdir(path, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && !HIDDEN.test(entry.name))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  } catch {
    return null;
  }
}

async function countChapters(path: string): Promise<number> {
  try {
    const entries = await readdir(path, { withFileTypes: true });
    return chapterFilesInOrder(entries.filter((entry) => !entry.isDirectory()).map(({ name }) => name))
      .length;
  } catch {
    return 0;
  }
}

async function disks(): Promise<string[]> {
  if (process.platform !== "win32") return ["/"];
  const letters = Array.from({ length: 24 }, (_, index) => `${String.fromCharCode(67 + index)}:\\`);
  const found = await Promise.all(
    letters.map((disk) =>
      stat(disk).then(
        () => true,
        () => false,
      ),
    ),
  );
  return letters.filter((_, index) => found[index]);
}
