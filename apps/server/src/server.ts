import { randomInt } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { constants } from "node:zlib";
import { type ErrorCode, MAX_FILE_BYTES, type NewAccount, OPDS_PATH } from "@app/api-contract";
import { APP_NAME } from "@app/api-contract/app";
import fastifyCompress from "@fastify/compress";
import fastifyStatic from "@fastify/static";
import fastify from "fastify";
import {
  hasZodFastifySchemaValidationErrors,
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Attempts } from "./accounts/attempts.ts";
import { byKey, bySession, guardRoutes, registerCookies } from "./accounts/guard.ts";
import { isFromElsewhere } from "./accounts/origin.ts";
import { createFirstAccount, isSetUp } from "./accounts/people.ts";
import { accountRoutes } from "./accounts/routes.ts";
import { adminRoutes } from "./admin/routes.ts";
import { openDatabase } from "./db/database.ts";
import { EventLog } from "./events.ts";
import { extensionAdminRoutes } from "./extensions/admin-routes.ts";
import { bringWork } from "./extensions/bring.ts";
import { Catalogs } from "./extensions/catalogs.ts";
import { Extensions } from "./extensions/extensions.ts";
import { ExtensionNetwork } from "./extensions/network.ts";
import { catalogRoutes } from "./extensions/routes.ts";
import { ExtensionRunner, type RunnerOptions } from "./extensions/runner.ts";
import { Imports } from "./importing/imports.ts";
import type { ReaderLimits } from "./importing/reader.ts";
import { AssetStore } from "./library/asset-store.ts";
import { indexPending } from "./library/chapter-index.ts";
import { LinkedWorks } from "./library/linked-works.ts";
import { Maintenance } from "./maintenance.ts";
import type { HomeNetwork } from "./network.ts";
import { noticeRoutes } from "./notice-routes.ts";
import { Notifier, type Send as SendNotice } from "./notices.ts";
import { opdsRoutes, readingAppRoutes } from "./opds/routes.ts";
import { Refusal } from "./refusal.ts";
import { apiRoutes } from "./routes.ts";
import { getInstanceId } from "./settings.ts";

export type ServerOptions = {
  /** Takes the place of the services of the browsers. */
  sendNotice?: SendNotice | undefined;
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
  /** Program that runs the extensions. A finished build has it in a file of its own. */
  extensionWorker?: string;
  extensionLimits?: RunnerOptions["limits"];
  /** Folder of the extensions that come with the app. */
  officialExtensions?: string;
  /** Made when there is none, to develop and to test. Its password can be as short as one wants. */
  account?: NewAccount;
  /** Asked for making the first account from another device. Without it, another one every time. */
  setupCode?: string;
  /** There is a proxy in front, and what it says about who is asking is true. */
  trustProxy?: boolean;
  /** Which other devices can come in. Without it, that is not known here. */
  network?: () => HomeNetwork | undefined;
  /** Goes back to a copy, right after answering. */
  onRestore?: (name: string) => void;
  log?: boolean;
};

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
  const events = new EventLog(db);
  if (options.account && !isSetUp(db)) await createFirstAccount(db, options.account);
  const cookieName = `session_${getInstanceId(db)}`;
  const setupCode = options.setupCode ?? newSetupCode();
  const app = fastify({
    logger: options.log ? { level: "warn" } : false,
    bodyLimit: 1024 * 1024,
    trustProxy: options.trustProxy ?? false,
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.removeContentTypeParser("text/plain");
  const maxUpload = options.maxUpload ?? MAX_FILE_BYTES;
  const runner = new ExtensionRunner({
    workerFile: options.extensionWorker,
    limits: options.extensionLimits,
    onLog: (id, text) => app.log.warn({ extension: id }, text),
  });
  const extensionNetwork = new ExtensionNetwork({ appName: APP_NAME });
  const extensions = new Extensions({
    db,
    events,
    runner,
    network: extensionNetwork,
    official: options.officialExtensions,
  });
  const imports = new Imports({
    db,
    store,
    dataDir: options.dataDir,
    maxUpload,
    workerFile: options.importWorker,
    limits: options.importLimits,
    bring: (order) => bringWork({ ...order, extensions, maxBytes: maxUpload }),
    onBrought: (end) => catalogs.brought(end),
    onError: (error, id) => {
      app.log.error(error, `import ${id}`);
      events.add("import.failed");
    },
  });
  const catalogs = new Catalogs({ db, extensions, imports });
  const backups = options.backupDir ?? join(options.dataDir, "backups");
  const maintenance = new Maintenance({
    db,
    sqlite,
    store,
    imports,
    linkedWorks,
    catalogs,
    events,
    backups,
    onError: (error, task) => app.log.error(error, task),
  });
  const notifier = new Notifier({
    db,
    send: options.sendNotice,
    onError: (error) => app.log.error(error, "notices"),
  });
  app.addHook("onClose", async () => {
    await notifier.stop();
    // Before anything that waits for them.
    await runner.close();
    await maintenance.stop();
    await imports.close();
    // Again, for what was asked for in between.
    await runner.close();
    extensionNetwork.close();
    sqlite.close();
  });

  app.addHook("onRequest", async (request, reply) => {
    if (isFromElsewhere(request)) return reply.code(403).send(failure("request.forbiddenOrigin"));
  });

  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    if (error instanceof Refusal) return reply.code(error.statusCode).send(failure(error.code));
    if (hasZodFastifySchemaValidationErrors(error) || (error.statusCode ?? 500) < 500) {
      return reply.code(error.statusCode ?? 400).send(failure("request.invalid"));
    }
    request.log.error(error);
    events.add("server.failed", { detail: `${request.method} ${request.routeOptions.url ?? ""}` });
    return reply.code(500).send(failure("server.unexpected"));
  });

  await app.register(fastifyCompress, {
    encodings: ["br", "gzip"],
    threshold: 2048,
    // The default quality takes seconds with the list of a big library.
    brotliOptions: { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } },
  });
  await app.register(fastifyStatic, { serve: false });
  const refreshFolders = async () => {
    await maintenance.run("folders");
    return (maintenance.list().find(({ kind }) => kind === "folders")?.amount ?? 0) > 0;
  };
  await registerCookies(app);
  await app.register(
    async (api) => {
      guardRoutes(api, { db, identify: bySession(db, cookieName) });
      await api.register(accountRoutes, { db, events, attempts: new Attempts(), cookieName, setupCode });
      await api.register(adminRoutes, {
        prefix: "/admin",
        db,
        store,
        events,
        maintenance,
        dataDir: options.dataDir,
        backups,
        network: options.network,
        onRestore: options.onRestore,
      });
      await api.register(extensionAdminRoutes, { prefix: "/admin", extensions });
      await api.register(catalogRoutes, { catalogs });
      await api.register(readingAppRoutes, { db });
      await api.register(noticeRoutes, { notifier });
      await api.register(apiRoutes, { db, store, linkedWorks, refreshFolders, imports, maxUpload });
    },
    { prefix: "/api" },
  );
  await app.register(
    async (catalog) => {
      guardRoutes(catalog, { db, identify: byKey(db, new Attempts()) });
      await catalog.register(opdsRoutes, { db, store });
    },
    { prefix: OPDS_PATH },
  );

  const { webDir } = options;
  if (webDir) {
    await app.register(fastifyStatic, {
      root: join(webDir, "assets"),
      prefix: "/assets/",
      decorateReply: false,
      immutable: true,
      // The build leaves each file compressed beside it.
      preCompressed: true,
      maxAge: "365d",
    });
  }
  app.setNotFoundHandler(async (request, reply) => {
    const { pathname } = new URL(request.url, "http://localhost");
    const isPage = webDir && request.method === "GET" && !/^\/(?:api|assets|opds)(?:\/|$)/.test(pathname);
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
  events.add("server.started");
  await extensions.prepare();
  await maintenance.run("folders");
  await imports.resume();
  await app.ready();
  if (options.backups) {
    maintenance.start();
    notifier.start();
  }
  return {
    app,
    db,
    sqlite,
    store,
    events,
    cookieName,
    setupCode,
    isSetUp: () => isSetUp(db),
    close: () => app.close(),
  };
}

/** Easy to copy by hand: without letters that look like others. */
function newSetupCode() {
  const letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const code = Array.from({ length: 8 }, () => letters[randomInt(letters.length)]).join("");
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}
