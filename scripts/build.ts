/**
 * Builds the app to be used, without what is only for developing it.
 *
 *   node scripts/build.ts <folder>
 */
import { cp, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { root, run } from "./processes.ts";

const vite = `${root}/node_modules/vite/bin/vite.js`;

/** Gives the exit code of the first step that fails, or 0. */
export async function build(folder: string): Promise<number> {
  await rm(folder, { recursive: true, force: true });
  const steps = [
    { cwd: `${root}/apps/web`, args: ["--outDir", `${folder}/web`, "--emptyOutDir"] },
    // Dependencies stay in node_modules; everything written here goes into one file.
    // The reading of imported files and the extensions run in other processes: they are programs of their own.
    { cwd: `${root}/apps/server`, args: ["--ssr", "src/main.ts", "--outDir", `${folder}/server`] },
    {
      cwd: `${root}/apps/server`,
      args: ["--ssr", "src/importing/worker.ts", "--outDir", `${folder}/import`],
    },
    {
      cwd: `${root}/apps/server`,
      args: ["--ssr", "src/extensions/worker.ts", "--outDir", `${folder}/extensions`],
    },
  ];
  for (const { cwd, args } of steps) {
    const { code } = await run({ name: "build", args: [vite, "build", "--logLevel", "warn", ...args], cwd })
      .done;
    if (code !== 0) return code;
  }
  await cp(`${root}/apps/server/migrations`, `${folder}/migrations`, { recursive: true });
  await cp(`${root}/extensions`, `${folder}/official`, { recursive: true });
  return 0;
}

/** Where the server finds each part of what was built. */
export const partsOf = (folder: string) => ({
  WEB_DIR: `${folder}/web`,
  MIGRATIONS_DIR: `${folder}/migrations`,
  IMPORT_WORKER: `${folder}/import/worker.js`,
  EXTENSION_WORKER: `${folder}/extensions/worker.js`,
  OFFICIAL_EXTENSIONS: `${folder}/official`,
});

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [, , folder] = process.argv;
  if (!folder) {
    console.error("Say in which folder: node scripts/build.ts <folder>");
    process.exit(1);
  }
  process.exitCode = await build(resolve(folder));
}
