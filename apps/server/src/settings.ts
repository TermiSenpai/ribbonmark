import { eq } from "drizzle-orm";
import type { Db, Transaction } from "./db/database.ts";
import { serverSettings } from "./db/schema.ts";

type Settings = {
  /** Folders of works that someone deleted. They are only added again if they are asked for. */
  ignoredFolders: string[];
};
const defaults: Settings = { ignoredFolders: [] };

export function getSetting<K extends keyof Settings>(db: Db | Transaction, key: K): Settings[K] {
  const row = db.select().from(serverSettings).where(eq(serverSettings.key, key)).get();
  return (row?.value as Settings[K] | undefined) ?? defaults[key];
}

export function saveSetting<K extends keyof Settings>(db: Db | Transaction, key: K, value: Settings[K]) {
  db.insert(serverSettings)
    .values({ key, value })
    .onConflictDoUpdate({ target: serverSettings.key, set: { value } })
    .run();
}

export function ignoreFolder(db: Db | Transaction, path: string) {
  saveSetting(db, "ignoredFolders", [...new Set([...getSetting(db, "ignoredFolders"), path])]);
}

export function stopIgnoringFolder(db: Db | Transaction, path: string) {
  const ignored = getSetting(db, "ignoredFolders");
  if (ignored.includes(path)) {
    saveSetting(
      db,
      "ignoredFolders",
      ignored.filter((other) => other !== path),
    );
  }
}
