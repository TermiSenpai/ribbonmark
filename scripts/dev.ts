/**
 * Development version: reloads with every change and keeps its own data, apart from the reading version.
 * It comes with a library of invented works; `pnpm dev --no-samples` leaves them out. And with an account,
 * `admin` with the password `admin`, that no other version has.
 */
import { loadEnv, root, run } from "./processes.ts";
import { useSamples, writeSamples } from "./samples.ts";

loadEnv();
const WEB_PORT = "4310";
const PORT = "4311";
const account = { name: "admin", password: "admin" };
const shared = { PORT, WEB_PORT };
const samples = process.argv.includes("--no-samples") ? [] : await writeSamples();
const folders = [process.env.LINKED_FOLDERS ?? "", ...samples].filter((path) => path.trim() !== "");

const processes = [
  run({
    name: "server",
    args: ["--watch", "apps/server/src/main.ts"],
    env: {
      ...shared,
      DATA_DIR: `${root}/.data/dev`,
      LINKED_FOLDERS: folders.join(";"),
      OFFICIAL_EXTENSIONS: `${root}/extensions`,
      DEV_ACCOUNT: `${account.name}:${account.password}`,
    },
  }),
  run({ name: "web", args: ["node_modules/vite/bin/vite.js"], cwd: `${root}/apps/web`, env: shared }),
];

const stop = () => {
  for (const { child } of processes) child.kill();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
if (samples.length > 0) void prepareSamples();
await Promise.race(processes.map(({ done }) => done));
stop();

async function prepareSamples() {
  const api = `http://localhost:${PORT}/api`;
  while (
    !(await fetch(`${api}/health`).then(
      ({ ok }) => ok,
      () => false,
    ))
  ) {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  await useSamples(api, account).catch((error: Error) => console.error(`Sample works: ${error.message}`));
}
