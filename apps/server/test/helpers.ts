import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Permissions } from "@app/api-contract";
import type { InjectOptions } from "fastify";
import sharp from "sharp";
import { onTestFinished } from "vitest";
import { acceptInvitation, invite } from "../src/accounts/people.ts";
import { openSession } from "../src/accounts/sessions.ts";
import { users } from "../src/db/schema.ts";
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

export const PASSWORD = "una clave larga";

/** With an account that administers, and requests made by it, unless `account` is null. */
export async function startServer({
  account = { name: "Inés", password: PASSWORD },
  ...options
}: Omit<Partial<ServerOptions>, "account"> & { account?: ServerOptions["account"] | null } = {}) {
  const dataDir = options.dataDir ?? (await temporaryFolder());
  const server = await createServer({
    dataDir,
    linkedFolders: [],
    sendNotice: async () => {},
    ...options,
    ...(account && { account }),
  });
  let closed = false;
  const close = async () => {
    if (!closed) await server.close();
    closed = true;
  };
  onTestFinished(close);

  const send = server.app.inject.bind(server.app) as (options: InjectOptions) => Promise<LightResponse>;
  /** Everything that somebody does, from a device of their own. Without anybody, as someone who just arrived. */
  const as = (userId: string | null) => {
    const device = { type: "computer", browser: null } as const;
    const token = userId && openSession(server.db, userId, { device, keep: true });
    const cookie = token ? `${server.cookieName}=${token}` : undefined;
    const inject = (options: InjectOptions | string) => {
      const { headers, ...rest } = typeof options === "string" ? { url: options, headers: {} } : options;
      return send({ ...rest, headers: { ...(cookie && { cookie }), ...headers } });
    };
    const request = async (
      method: "GET" | "PUT" | "PATCH" | "POST" | "DELETE",
      url: string,
      payload?: object,
    ) => {
      const response = await inject({ method, url: `/api${url}`, ...(payload ? { payload } : {}) });
      return { status: response.statusCode, body: response.body ? response.json() : undefined };
    };
    const get = async (url: string) => (await request("GET", url)).body;
    return { userId, cookie, inject, request, get };
  };
  /** Somebody else with an account. */
  const addPerson = async (name: string, permissions: Partial<Permissions> = {}) => {
    const all: Permissions = { role: "reader", maxAge: null, libraryIds: ["main"], ...permissions };
    const { token } = invite(server.db, all);
    return as((await acceptInvitation(server.db, token, { name, password: PASSWORD })).userId);
  };

  const first = as(server.db.select().from(users).get()?.id ?? null);
  const app = Object.assign(server.app, { inject: first.inject });
  return { ...server, ...first, app, dataDir, close, as, addPerson };
}
type LightResponse = Awaited<ReturnType<Awaited<ReturnType<typeof createServer>>["app"]["inject"]>>;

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
