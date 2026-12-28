import type { Readable } from "node:stream";
import { type Entry, fromBufferPromise, openPromise, type ZipFile } from "yauzl";
import type { FileTree } from "./imported.ts";
import { ImportRefusal } from "./refusal.ts";

export type ArchiveLimits = {
  files: number;
  /** Everything inside, once open. */
  totalBytes: number;
  /** One text. Media are not read here. */
  textBytes: number;
};

const defaults: ArchiveLimits = { files: 50_000, totalBytes: 8 * 1024 ** 3, textBytes: 64 * 1024 ** 2 };

/** Left there by the systems where the file was made. */
const isLeftover = (path: string) =>
  /(?:^|\/)(?:__MACOSX\/|\.DS_Store$|Thumbs\.db$|desktop\.ini$|\._)/i.test(path);

/** Opens a ZIP without taking it out: its files are read one by one, from memory or from disk. */
export async function openArchive(
  source: string | Buffer,
  limits: Partial<ArchiveLimits> = {},
): Promise<Archive> {
  const allowed = { ...defaults, ...limits };
  const options = { autoClose: false, lazyEntries: true } as const;
  const file = await (typeof source === "string"
    ? openPromise(source, options)
    : fromBufferPromise(source, options)
  ).catch((error) => {
    throw new ImportRefusal("import.damaged", error);
  });
  try {
    if (file.entryCount > allowed.files) throw new ImportRefusal("import.tooLarge");
    const entries = new Map<string, Entry>();
    let total = 0;
    for await (const entry of file.eachEntry()) {
      if (entry.fileName.endsWith("/") || isLeftover(entry.fileName)) continue;
      if (entry.isEncrypted()) throw new ImportRefusal("import.protected");
      total += entry.uncompressedSize;
      if (total > allowed.totalBytes) throw new ImportRefusal("import.tooLarge");
      entries.set(entry.fileName, entry);
    }
    return new Archive(file, entries, allowed);
  } catch (error) {
    file.close();
    throw error instanceof ImportRefusal ? error : new ImportRefusal("import.damaged", error);
  }
}

export class Archive implements FileTree {
  readonly paths: readonly string[];
  private readonly file: ZipFile;
  private readonly entries: Map<string, Entry>;
  private readonly folded: Map<string, Entry>;
  private readonly limits: ArchiveLimits;

  constructor(file: ZipFile, entries: Map<string, Entry>, limits: ArchiveLimits) {
    this.file = file;
    this.entries = entries;
    this.folded = new Map([...entries].map(([path, entry]) => [path.toLowerCase(), entry]));
    this.limits = limits;
    this.paths = [...entries.keys()];
  }

  has(path: string): boolean {
    return this.find(path) !== undefined;
  }

  size(path: string): number {
    return this.find(path)?.uncompressedSize ?? 0;
  }

  async read(path: string): Promise<Buffer> {
    if (this.size(path) > this.limits.textBytes) throw new ImportRefusal("import.tooLarge");
    try {
      const parts: Buffer[] = [];
      // The library stops as soon as there is more than the file said that it would have.
      for await (const part of await this.stream(path)) parts.push(part as Buffer);
      return Buffer.concat(parts);
    } catch (error) {
      throw error instanceof ImportRefusal ? error : new ImportRefusal("import.damaged", error);
    }
  }

  async stream(path: string): Promise<Readable> {
    const entry = this.find(path);
    if (!entry) throw new ImportRefusal("import.damaged");
    return this.file.openReadStreamPromise(entry);
  }

  close() {
    this.file.close();
  }

  private find(path: string): Entry | undefined {
    return this.entries.get(path) ?? this.folded.get(path.toLowerCase());
  }
}
