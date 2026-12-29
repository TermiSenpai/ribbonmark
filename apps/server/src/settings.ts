import { randomBytes } from "node:crypto";
import type { ServerSettings } from "@app/api-contract";
import { eq } from "drizzle-orm";
import type { Db, Transaction } from "./db/database.ts";
import { serverSettings } from "./db/schema.ts";

type Settings = {
  /** Folders of works that someone deleted. They are only added again if they are asked for. */
  ignoredFolders: string[];
  /** Tells this installation from another one in the same computer. */
  instanceId: string;
  /** Other devices of the house can come in. */
  networkOpen: boolean;
  server: ServerSettings;
  /** What the notices are signed with. Made the first time that somebody wants them. */
  noticeKeys: { publicKey: string; privateKey: string } | null;
};
const defaults: Settings = {
  ignoredFolders: [],
  instanceId: "",
  networkOpen: false,
  noticeKeys: null,
  server: { backupHour: 4, dailyBackups: 7, weeklyBackups: 4, checkFoldersEvery: 60 },
};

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

export function getInstanceId(db: Db): string {
  const known = getSetting(db, "instanceId");
  if (known) return known;
  const id = randomBytes(6).toString("hex");
  saveSetting(db, "instanceId", id);
  return id;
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
