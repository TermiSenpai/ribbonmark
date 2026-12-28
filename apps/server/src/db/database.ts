import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { type BetterSQLite3Database, drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import * as schema from "./schema.ts";

export type Db = BetterSQLite3Database<typeof schema>;
export type Transaction = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Sqlite = Database.Database;

const defaultMigrations = fileURLToPath(new URL("../../migrations", import.meta.url));

export async function openDatabase(dataDir: string, migrationsFolder = defaultMigrations) {
  await mkdir(dataDir, { recursive: true });
  const sqlite = new Database(join(dataDir, "app.db"));
  sqlite.pragma("journal_mode = WAL");
  // What was saved is still there after a power cut: here someone is writing a book.
  sqlite.pragma("synchronous = FULL");
  sqlite.pragma("busy_timeout = 5000");

  if (hasPendingMigrations(sqlite, migrationsFolder)) {
    const backups = join(dataDir, "backups");
    await mkdir(backups, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    await sqlite.backup(join(backups, `before-migration-${stamp}.db`));
  }
  // Rebuilding a table inside a migration would trigger the cascades.
  sqlite.pragma("foreign_keys = OFF");
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder });
  sqlite.pragma("foreign_keys = ON");
  return { db, sqlite };
}

/** False for a new database: there is nothing to lose yet. */
function hasPendingMigrations(sqlite: Database.Database, migrationsFolder: string): boolean {
  const exists = sqlite
    .prepare("select 1 from sqlite_master where type = 'table' and name = '__drizzle_migrations'")
    .get();
  if (!exists) return false;
  const last = sqlite.prepare("select max(created_at) as at from __drizzle_migrations").get() as {
    at: number | null;
  };
  return readMigrationFiles({ migrationsFolder }).some(
    (migration) => migration.folderMillis > (last.at ?? 0),
  );
}
