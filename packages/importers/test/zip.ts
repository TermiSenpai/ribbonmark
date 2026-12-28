import { buffer } from "node:stream/consumers";
import yazl from "yazl";

/** A ZIP file in memory, for the tests. */
export function zip(files: Record<string, string | Buffer>, compress = true): Promise<Buffer> {
  const file = new yazl.ZipFile();
  for (const [name, data] of Object.entries(files)) file.addBuffer(Buffer.from(data), name, { compress });
  file.end();
  return buffer(file.outputStream);
}
