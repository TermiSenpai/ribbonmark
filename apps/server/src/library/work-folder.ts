import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { basename, join, sep } from "node:path";

export type FileInfo = { path: string; realPath: string; size: number; modifiedMs: number };

/** Read-only view of a linked folder. It has no way to write, nor to read outside the folder. */
export class WorkFolder {
  readonly name: string;
  private readonly root: string;

  private constructor(name: string, root: string) {
    this.name = name;
    this.root = root;
  }

  /** Null when the folder is missing, for example in a disk that is not connected. */
  static async open(path: string): Promise<WorkFolder | null> {
    try {
      const root = await realpath(path);
      return (await stat(root)).isDirectory() ? new WorkFolder(basename(root), root) : null;
    } catch {
      return null;
    }
  }

  async files(): Promise<string[]> {
    const entries = await readdir(this.root, { withFileTypes: true });
    return entries.filter((entry) => !entry.isDirectory()).map((entry) => entry.name);
  }

  async find(path: string): Promise<FileInfo | null> {
    try {
      const real = await realpath(join(this.root, path));
      if (!real.startsWith(this.root.endsWith(sep) ? this.root : this.root + sep)) return null;
      const info = await stat(real);
      return info.isFile() ? { path, realPath: real, size: info.size, modifiedMs: info.mtimeMs } : null;
    } catch {
      return null;
    }
  }

  async readText(path: string): Promise<string | null> {
    const file = await this.find(path);
    return file ? readFile(file.realPath, "utf8") : null;
  }
}
