import { resolve } from "node:path";
import { createServer } from "./server.ts";

const { env } = process;
const port = Number(env.PORT ?? 4300);
const folders = (env.LINKED_FOLDERS ?? "").split(";").map((path) => path.trim());

const { app, close } = await createServer({
  dataDir: resolve(env.DATA_DIR ?? ".data/reading"),
  linkedFolders: folders.filter((path) => path !== ""),
  log: true,
  backups: true,
  ...(env.BACKUP_DIR ? { backupDir: resolve(env.BACKUP_DIR) } : {}),
  ...(env.WEB_DIR ? { webDir: resolve(env.WEB_DIR) } : {}),
  ...(env.IMPORT_WORKER ? { importWorker: resolve(env.IMPORT_WORKER) } : {}),
  ...(env.MIGRATIONS_DIR ? { migrationsFolder: resolve(env.MIGRATIONS_DIR) } : {}),
});

// Never the whole network: there are no passwords yet.
await app.listen({ host: "127.0.0.1", port });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void close().then(() => process.exit(0)));
}
