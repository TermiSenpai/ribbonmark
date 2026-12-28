import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { onTestFinished } from "vitest";
import { createServer, type ServerOptions } from "../src/server.ts";

export async function temporaryFolder() {
  const path = await mkdtemp(join(tmpdir(), "reader-test-"));
  onTestFinished(() => rm(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  return path;
}

export const picture = (width: number, height: number, color = "#336699") =>
  sharp({ create: { width, height, channels: 3, background: color } })
    .png()
    .toBuffer();

export async function writeWork(folder: string, files: Record<string, string | Buffer>) {
  for (const [name, content] of Object.entries(files)) {
    await mkdir(join(folder, name, ".."), { recursive: true });
    await writeFile(join(folder, name), content);
  }
}

export const sampleWork = async () => ({
  "work.yaml": 'title: "La sal"\nauthors: [Inés]\nsynopsis: "Un faro."\nstatus: ongoing\n',
  "cover.png": await picture(20, 30),
  "media/faro.png": await picture(64, 32),
  "01-el-faro.md": [
    "# El faro",
    "La primera noche no durmió nadie en la casa del farero.",
    '![El faro de noche](media/faro.png "El faro")',
    "A las 10:30 se apagó la luz y todos miraron hacia el mar.",
  ].join("\n\n"),
  "02-la-sal.md": "# La sal\n\nPor la mañana la sal lo cubría todo, hasta las ventanas.",
});

export async function startServer(options: Partial<ServerOptions> = {}) {
  const dataDir = options.dataDir ?? (await temporaryFolder());
  const server = await createServer({ dataDir, linkedFolders: [], ...options });
  let closed = false;
  const close = async () => {
    if (!closed) await server.close();
    closed = true;
  };
  onTestFinished(close);
  const request = async (
    method: "GET" | "PUT" | "PATCH" | "POST" | "DELETE",
    url: string,
    payload?: object,
  ) => {
    const response = await server.app.inject({ method, url: `/api${url}`, ...(payload ? { payload } : {}) });
    return { status: response.statusCode, body: response.body ? response.json() : undefined };
  };
  return { ...server, dataDir, close, request, get: async (url: string) => (await request("GET", url)).body };
}

/** Name, content and modification time of every file, to prove that a folder was left alone. */
export async function fingerprint(folder: string) {
  const names = (await readdir(folder, { recursive: true })).sort();
  const lines = await Promise.all(
    names.map(async (name) => {
      const info = await stat(join(folder, name));
      if (info.isDirectory()) return name;
      const hash = createHash("sha256")
        .update(await readFile(join(folder, name)))
        .digest("hex");
      return `${name} ${info.mtimeMs} ${hash}`;
    }),
  );
  return lines.join("\n");
}
