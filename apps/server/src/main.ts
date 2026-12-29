import { resolve } from "node:path";
import { runServer } from "./running.ts";

const { env } = process;
const folders = (env.LINKED_FOLDERS ?? "").split(";").map((path) => path.trim());
/** Only the development version gives it: `scripts/dev.ts`. */
const [name, password] = env.DEV_ACCOUNT?.split(":") ?? [];

const server = await runServer({
  port: Number(env.PORT ?? 4300),
  dataDir: resolve(env.DATA_DIR ?? ".data/reading"),
  linkedFolders: folders.filter((path) => path !== ""),
  log: true,
  backups: true,
  trustProxy: env.TRUST_PROXY === "true",
  ...(env.HOST ? { host: env.HOST } : {}),
  ...(name && password ? { account: { name, password } } : {}),
  ...(env.BACKUP_DIR ? { backupDir: resolve(env.BACKUP_DIR) } : {}),
  ...(env.WEB_DIR ? { webDir: resolve(env.WEB_DIR) } : {}),
  ...(env.IMPORT_WORKER ? { importWorker: resolve(env.IMPORT_WORKER) } : {}),
  ...(env.EXTENSION_WORKER ? { extensionWorker: resolve(env.EXTENSION_WORKER) } : {}),
  ...(env.OFFICIAL_EXTENSIONS ? { officialExtensions: resolve(env.OFFICIAL_EXTENSIONS) } : {}),
  ...(env.MIGRATIONS_DIR ? { migrationsFolder: resolve(env.MIGRATIONS_DIR) } : {}),
});

if (!server.isSetUp) {
  console.log("There is no account yet: open the app to make the first one.");
  console.log(`From another device it asks for this code: ${server.setupCode}`);
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void server.close().then(() => process.exit(0)));
}
