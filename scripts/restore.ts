/**
 * Takes the reading version back to one of its daily copies.
 *
 *   node scripts/restore.ts                 says which copies there are
 *   node scripts/restore.ts 2026-12-20      puts that one in the place of what there is, which is set aside
 */
import { isReading, loadEnv, root, run } from "./processes.ts";

const day = process.argv[2];
if (day !== undefined && (await isReading())) {
  console.error("The reading version is open. Close it and try again.");
  process.exit(1);
}
loadEnv();
const { done } = run({
  name: "restore",
  args: ["apps/server/src/restore.ts", ...(day === undefined ? [] : [day])],
  env: { DATA_DIR: process.env.DATA_DIR ?? `${root}/.data/reading` },
});
process.exitCode = (await done).code;
