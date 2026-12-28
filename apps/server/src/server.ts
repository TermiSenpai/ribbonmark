import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { constants } from "node:zlib";
import { type ErrorCode, MAX_FILE_BYTES } from "@app/api-contract";
import fastifyCompress from "@fastify/compress";
import fastifyStatic from "@fastify/static";
import fastify from "fastify";
import {
  hasZodFastifySchemaValidationErrors,
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { openDatabase } from "./db/database.ts";
import { Imports } from "./importing/imports.ts";
import type { ReaderLimits } from "./importing/reader.ts";
import { AssetStore } from "./library/asset-store.ts";
import { indexPending } from "./library/chapter-index.ts";
import { LinkedWorks } from "./library/linked-works.ts";
import { Maintenance } from "./maintenance.ts";
import { localUserId } from "./reading.ts";
import { Refusal } from "./refusal.ts";
import { apiRoutes } from "./routes.ts";

export type ServerOptions = {
  dataDir: string;
  /** Built web app. Without it only the API is served. */
  webDir?: string;
  /** Folders to add as works, if they are not there yet. */
  linkedFolders: readonly string[];
  migrationsFolder?: string;
  /** Makes a copy of everything every day, and throws away what expired. */
  backups?: boolean;
  /** Where the copies go. Better in another disk. */
  backupDir?: string;
  /** Bytes of the largest file that can be sent. */
  maxUpload?: number;
  /** Program that reads what is imported. A finished build has it in a file of its own. */
  importWorker?: string;
  importLimits?: Partial<ReaderLimits>;
  log?: boolean;
};

/** Only this computer, until there are passwords. Also stops sites that point their domain here. */
const LOCAL_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/;

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const failure = (error: ErrorCode) => ({ error });

export async function createServer(options: ServerOptions) {
  const { db, sqlite } = await openDatabase(options.dataDir, options.migrationsFolder);
  indexPending(db);
  const store = new AssetStore(db, options.dataDir);
  const linkedWorks = new LinkedWorks(db, store);
  const app = fastify({ logger: options.log ? { level: "warn" } : false, bodyLimit: 1024 * 1024 });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.removeContentTypeParser("text/plain");
  const maxUpload = options.maxUpload ?? MAX_FILE_BYTES;
  const imports = new Imports({
    db,
    store,
    dataDir: options.dataDir,
    maxUpload,
    workerFile: options.importWorker,
    limits: options.importLimits,
    onError: (error, id) => app.log.error(error, `import ${id}`),
  });
  let maintenance: Maintenance | undefined;
  app.addHook("onClose", async () => {
    await maintenance?.stop();
    await imports.close();
    sqlite.close();
  });

  app.addHook("onRequest", async (request, reply) => {
    const { host = "", origin } = request.headers;
    const foreign = origin !== undefined && !LOCAL_HOST.test(origin.replace(/^https?:\/\//, ""));
    if (!LOCAL_HOST.test(host) || foreign) return reply.code(403).send(failure("request.forbiddenOrigin"));
  });

  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    if (error instanceof Refusal) return reply.code(error.statusCode).send(failure(error.code));
    if (hasZodFastifySchemaValidationErrors(error) || (error.statusCode ?? 500) < 500) {
      return reply.code(error.statusCode ?? 400).send(failure("request.invalid"));
    }
    request.log.error(error);
    return reply.code(500).send(failure("server.unexpected"));
  });

  await app.register(fastifyCompress, {
    encodings: ["br", "gzip"],
    threshold: 2048,
    // The default quality takes seconds with the list of a big library.
    brotliOptions: { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } },
  });
  await app.register(fastifyStatic, { serve: false });
  await app.register(apiRoutes, {
    prefix: "/api",
    db,
    store,
    linkedWorks,
    imports,
    userId: localUserId(db),
    maxUpload,
  });

  const { webDir } = options;
  if (webDir) {
    await app.register(fastifyStatic, {
      root: join(webDir, "assets"),
      prefix: "/assets/",
      decorateReply: false,
      immutable: true,
      maxAge: "365d",
    });
  }
  app.setNotFoundHandler(async (request, reply) => {
    const { pathname } = new URL(request.url, "http://localhost");
    const isPage = webDir && request.method === "GET" && !/^\/(?:api|assets)(?:\/|$)/.test(pathname);
    if (!isPage) return reply.code(404).send(failure("notFound"));
    if (/^\/[\w-]+\.(?:js|svg|png|ico|webmanifest)$/.test(pathname))
      return reply.sendFile(pathname.slice(1), webDir);
    return reply
      .type("text/html; charset=utf-8")
      .header("cache-control", "no-cache")
      .header("content-security-policy", CONTENT_SECURITY_POLICY)
      .header("referrer-policy", "same-origin")
      .header("x-content-type-options", "nosniff")
      .send(await readFile(join(webDir, "index.html")));
  });

  for (const folder of options.linkedFolders) {
    if (linkedWorks.isKnown(folder)) continue;
    await linkedWorks.link(folder).catch((error: Error) => app.log.warn({ folder }, error.message));
  }
  await linkedWorks.refresh();
  await imports.resume();
  await app.ready();
  if (options.backups) {
    maintenance = new Maintenance({
      db,
      sqlite,
      store,
      imports,
      backups: options.backupDir ?? join(options.dataDir, "backups"),
      onError: (error, task) => app.log.error(error, task),
    });
  }
  return { app, db, sqlite, store, close: () => app.close() };
}
