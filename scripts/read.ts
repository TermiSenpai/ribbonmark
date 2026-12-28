/**
 * Reading version: a finished build with its own data. Work on the code does not touch it.
 *
 *   node scripts/read.ts            open it, building it only if there is none
 *   node scripts/read.ts --update   check the code, build it and replace the previous one;
 *                                   if it is open, the new one waits until it is opened again
 */
import { spawn } from "node:child_process";
import { cp, rename, rm, stat } from "node:fs/promises";
import { loadEnv, root, run } from "./processes.ts";

const PORT = "4300";
const url = `http://localhost:${PORT}`;
const release = `${root}/apps/server/dist`;
/** Finished, but not in use yet. */
const prepared = `${release}-next`;
const vite = `${root}/node_modules/vite/bin/vite.js`;

if (process.argv.includes("--update")) await update();
else await open();

async function update() {
  const step = async (args: string[], cwd = root) => {
    const { code } = await run({ name: "step", args, cwd }).done;
    if (code !== 0) {
      console.error("The reading version has not changed.");
      process.exit(code);
    }
  };
  await step(["scripts/check.ts"]);
  await build(step);
  if (await isRunning()) {
    console.log("Ready. It is open now, so the new version starts the next time you open it.");
    return;
  }
  await usePrepared();
  console.log("Updated.");
}

async function build(step: (args: string[], cwd?: string) => Promise<void>) {
  const next = `${release}-building`;
  await rm(next, { recursive: true, force: true });
  await step(
    [vite, "build", "--logLevel", "warn", "--outDir", `${next}/web`, "--emptyOutDir"],
    `${root}/apps/web`,
  );
  // Dependencies stay in node_modules; everything written here goes into one file.
  await step(
    [vite, "build", "--logLevel", "warn", "--ssr", "src/main.ts", "--outDir", `${next}/server`],
    `${root}/apps/server`,
  );
  await cp(`${root}/apps/server/migrations`, `${next}/migrations`, { recursive: true });
  await rm(prepared, { recursive: true, force: true });
  await rename(next, prepared);
}

/** Never while it is open: the page and the server have to be of the same version. */
async function usePrepared() {
  if (!(await stat(prepared).catch(() => null))) return;
  await rm(release, { recursive: true, force: true });
  await rename(prepared, release);
}

async function open() {
  if (await isRunning()) return openBrowser();
  await usePrepared();
  if (!(await stat(`${release}/server/main.js`).catch(() => null))) {
    await build(async (args, cwd = root) => {
      const { code } = await run({ name: "build", args, cwd }).done;
      if (code !== 0) process.exit(code);
    });
    await usePrepared();
  }
  loadEnv();
  const { child, done } = run({
    name: "reading",
    args: [`${release}/server/main.js`],
    env: {
      NODE_ENV: "production",
      PORT,
      DATA_DIR: `${root}/.data/reading`,
      WEB_DIR: `${release}/web`,
      MIGRATIONS_DIR: `${release}/migrations`,
    },
  });
  process.on("SIGINT", () => child.kill());
  process.on("SIGTERM", () => child.kill());
  let exited = false;
  void done.then(() => (exited = true));
  while (!exited && !(await isRunning())) await new Promise((resolve) => setTimeout(resolve, 200));
  if (!exited) {
    console.log(`Reading at ${url}. Close this window to stop.`);
    openBrowser();
  }
  process.exitCode = (await done).code;
}

async function isRunning() {
  try {
    return (await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(1000) })).ok;
  } catch {
    return false;
  }
}

function openBrowser() {
  if (process.argv.includes("--no-open")) return;
  const [command, ...args] =
    process.platform === "win32"
      ? ["cmd", "/c", "start", "", url]
      : [process.platform === "darwin" ? "open" : "xdg-open", url];
  spawn(command!, args, { stdio: "ignore", detached: true }).unref();
}
