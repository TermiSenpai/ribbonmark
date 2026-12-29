import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";

/**
 * Writes to the disk what arrives. If it fails, it waits until the disk has finished with the file: one that
 * is deleted before it was even open appears afterwards, and nobody deletes it.
 */
export async function saveFile(source: AsyncIterable<Buffer>, path: string): Promise<void> {
  const file = createWriteStream(path);
  try {
    await pipeline(source, file);
  } catch (error) {
    if (!file.closed) await once(file, "close").catch(() => {});
    throw error;
  }
}
