/** Development version: reloads with every change and keeps its own data, apart from the reading version. */
import { loadEnv, root, run } from "./processes.ts";

loadEnv();
const WEB_PORT = "4310";
const PORT = "4311";
const shared = { PORT, WEB_PORT };

const processes = [
  run({
    name: "server",
    args: ["--watch", "apps/server/src/main.ts"],
    env: { ...shared, DATA_DIR: `${root}/.data/dev` },
  }),
  run({ name: "web", args: ["node_modules/vite/bin/vite.js"], cwd: `${root}/apps/web`, env: shared }),
];

const stop = () => {
  for (const { child } of processes) child.kill();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
await Promise.race(processes.map(({ done }) => done));
stop();
