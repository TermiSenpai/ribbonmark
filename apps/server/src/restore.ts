/**
 * Goes back to a copy.
 *
 *   node apps/server/src/restore.ts                 says which copies there are
 *   node apps/server/src/restore.ts 2026-12-20      puts that one in the place of what there is
 */
import { join, resolve } from "node:path";
import { listBackups, restoreBackup } from "./backup.ts";

const { env } = process;
const dataDir = resolve(env.DATA_DIR ?? ".data/reading");
const folder = resolve(env.BACKUP_DIR || join(dataDir, "backups"));
const name = process.argv[2];

const backups = await listBackups(folder);
if (backups.length === 0) {
  console.log(`There are no copies in ${folder}.`);
} else if (name === undefined) {
  for (const { name: day, size, media } of backups) {
    console.log(`${day}  ${(size / 1024 ** 2).toFixed(1)} MB, ${media} media files`);
  }
} else if (!backups.some((backup) => backup.name === name)) {
  console.error(`There is no copy called ${name}.`);
  process.exitCode = 1;
} else {
  const { setAside, missing } = await restoreBackup({ dataDir, folder, name });
  console.log(`Restored the copy of ${name}. What there was is in ${setAside}.`);
  if (missing.length > 0) console.log(`${missing.length} media files were not in the copy.`);
}
