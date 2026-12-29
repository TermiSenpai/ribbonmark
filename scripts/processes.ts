import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("..", import.meta.url));

export type Command = { name: string; args: string[]; cwd?: string; env?: Record<string, string> };

/** Runs a tool with this same Node, without a shell in between. Resolves with its exit code. */
export function run({ args, cwd = root, env = {} }: Command, options: { quiet?: boolean } = {}) {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: options.quiet ? ["ignore", "pipe", "pipe"] : "inherit",
  });
  let output = "";
  child.stdout?.on("data", (chunk) => (output += chunk));
  child.stderr?.on("data", (chunk) => (output += chunk));
  const done = new Promise<{ code: number; output: string }>((resolve) => {
    child.on("error", (error) => resolve({ code: 1, output: String(error) }));
    child.on("exit", (code) => resolve({ code: code ?? 1, output }));
  });
  return { child, done };
}

/** Reads .env if there is one. What is already set wins. */
export function loadEnv() {
  try {
    process.loadEnvFile(`${root}/.env`);
  } catch {
    // Without the file the app starts with an empty library.
  }
}

/** Another program can have the usual port, so .env can say a different one. */
export const readingPort = () => process.env.PORT || "4300";
export const readingUrl = () => `http://localhost:${readingPort()}`;

/** The reading version may be open in another window. */
export async function isReading(): Promise<boolean> {
  try {
    return (await fetch(`${readingUrl()}/api/health`, { signal: AbortSignal.timeout(1000) })).ok;
  } catch {
    return false;
  }
}
