/**
 * Reading version: a finished build with its own data. Work on the code does not touch it.
 *
 *   node scripts/read.ts            open it. The first time it also installs what it needs and builds it
 *   node scripts/read.ts --update   check the code, build it and replace the previous one;
 *                                   if it is open, the new one waits until it is opened again
 */
import { spawn } from "node:child_process";
import { readFile, rename, rm, stat } from "node:fs/promises";
import { build, partsOf } from "./build.ts";
import { isReading, loadEnv, readingPort, readingUrl, root, run } from "./processes.ts";

const release = `${root}/apps/server/dist`;
/** Finished, but not in use yet. */
const prepared = `${release}-next`;

if (process.argv.includes("--update")) await update();
else await open();

async function update() {
  const { code } = await run({ name: "check", args: ["scripts/check.ts"] }).done;
  if (code !== 0) stop(code);
  await prepare();
  loadEnv();
  if (await isReading()) {
    console.log("Ready. It is open now, so the new version starts the next time you open it.");
    return;
  }
  await usePrepared();
  console.log("Updated.");
}

async function prepare() {
  const next = `${release}-building`;
  const code = await build(next);
  if (code !== 0) stop(code);
  await rm(prepared, { recursive: true, force: true });
  await rename(next, prepared);
}

function stop(code: number): never {
  console.error("The reading version has not changed.");
  process.exit(code);
}

/** The first time there is only the code. pnpm comes through npm, that every Node has. */
async function install() {
  if (await stat(`${root}/node_modules/vite`).catch(() => null)) return;
  console.log("Preparing the app for the first time. It takes a few minutes.");
  const { packageManager } = JSON.parse(await readFile(`${root}/package.json`, "utf8"));
  const child = spawn(`npx --yes ${packageManager} install --frozen-lockfile`, {
    cwd: root,
    shell: true,
    stdio: "inherit",
  });
  const code = await new Promise<number>((resolve) => {
    child.on("error", () => resolve(1));
    child.on("exit", (exit) => resolve(exit ?? 1));
  });
  if (code === 0) return;
  console.error("It could not be prepared. Check the connection and try again.");
  process.exit(code);
}

/** Never while it is open: the page and the server have to be of the same version. */
async function usePrepared() {
  if (!(await stat(prepared).catch(() => null))) return;
  await rm(release, { recursive: true, force: true });
  await rename(prepared, release);
}

async function open() {
  loadEnv();
  if (await isReading()) return openBrowser();
  await install();
  await usePrepared();
  if (!(await stat(`${release}/server/main.js`).catch(() => null))) {
    await prepare();
    await usePrepared();
  }
  const { child, done } = run({
    name: "reading",
    args: [`${release}/server/main.js`],
    env: {
      NODE_ENV: "production",
      PORT: readingPort(),
      DATA_DIR: `${root}/.data/reading`,
      ...partsOf(release),
    },
  });
  process.on("SIGINT", () => child.kill());
  process.on("SIGTERM", () => child.kill());
  let exited = false;
  void done.then(() => (exited = true));
  while (!exited && !(await isReading())) await new Promise((resolve) => setTimeout(resolve, 200));
  if (!exited) {
    console.log(`Reading at ${readingUrl()}. Close this window to stop.`);
    openBrowser();
  }
  process.exitCode = (await done).code;
}

function openBrowser() {
  if (process.argv.includes("--no-open")) return;
  const [command, ...args] =
    process.platform === "win32"
      ? ["cmd", "/c", "start", "", readingUrl()]
      : [process.platform === "darwin" ? "open" : "xdg-open", readingUrl()];
  const browser = spawn(command!, args, { stdio: "ignore", detached: true });
  // A server without a screen has nothing to open it with, and the app goes on.
  browser.on("error", () => {});
  browser.unref();
}
