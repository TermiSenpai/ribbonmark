import { z } from "zod";
import { errorCodes } from "./schemas.ts";

const isoDate = z.iso.datetime();

export const taskKinds = ["folders", "backup", "trash", "media", "catalogs"] as const;
export const taskKindSchema = z.enum(taskKinds);
export type TaskKind = z.infer<typeof taskKindSchema>;
export const taskStateSchema = z.enum(["running", "done", "failed"]);
export type TaskState = z.infer<typeof taskStateSchema>;

/** The last time that the server did something by itself. */
export const taskSchema = z.object({
  kind: taskKindSchema,
  state: taskStateSchema,
  /** Things that changed, or bytes in a copy. */
  amount: z.number().nullable(),
  error: z.enum(errorCodes).nullable(),
  startedAt: isoDate,
  finishedAt: isoDate.nullable(),
});
export type Task = z.infer<typeof taskSchema>;

export const eventLevels = ["info", "warning", "error"] as const;
export const eventLevelSchema = z.enum(eventLevels);
export type EventLevel = z.infer<typeof eventLevelSchema>;
export const eventCodes = [
  "server.started",
  "server.failed",
  "account.created",
  "account.deleted",
  "account.signedIn",
  "account.refused",
  "account.blocked",
  "account.passwordChanged",
  "account.passwordReset",
  "folder.checked",
  "folder.failed",
  "backup.made",
  "backup.failed",
  "backup.restored",
  "trash.emptied",
  "media.cleaned",
  "maintenance.failed",
  "import.failed",
  "network.opened",
  "network.closed",
  "extension.installed",
  "extension.updated",
  "extension.removed",
  "extension.failed",
] as const;
export const eventCodeSchema = z.enum(eventCodes);
export type EventCode = z.infer<typeof eventCodeSchema>;

export const eventSchema = z.object({
  id: z.number().int(),
  at: isoDate,
  level: eventLevelSchema,
  code: eventCodeSchema,
  amount: z.number().nullable(),
  /** A folder, an address, the name of an account or a day. Never what anyone reads. */
  detail: z.string().nullable(),
});
export type ServerEvent = z.infer<typeof eventSchema>;

export const adminOverviewSchema = z.object({
  startedAt: isoDate,
  works: z.number().int(),
  people: z.number().int(),
  /** Bytes: what the app takes, and what is left in its disk. */
  disk: z.object({ used: z.number(), free: z.number() }),
  lastBackupAt: isoDate.nullable(),
});
export type AdminOverview = z.infer<typeof adminOverviewSchema>;

export const backupSchema = z.object({
  /** The day it was made, as in 2026-12-28. */
  name: z.string(),
  createdAt: isoDate,
  size: z.number(),
});
export type Backup = z.infer<typeof backupSchema>;

/** Minutes between two looks at the linked folders. With 0, only when someone opens the app. */
export const folderIntervals = [0, 15, 60, 360, 1440] as const;
export const serverSettingsSchema = z.object({
  /** Hour of the clock of the server. */
  backupHour: z.number().int().min(0).max(23),
  dailyBackups: z.number().int().min(1).max(60),
  weeklyBackups: z.number().int().min(0).max(52),
  checkFoldersEvery: z.union(folderIntervals.map((minutes) => z.literal(minutes))),
});
export type ServerSettings = z.infer<typeof serverSettingsSchema>;

export const networkSchema = z.object({
  /** Whether other devices of the house can come in. */
  open: z.boolean(),
  /** Decided on starting the server, so it cannot be changed from here. */
  fixed: z.boolean(),
  /** Where to find it from them. */
  addresses: z.array(z.string()),
});
export type Network = z.infer<typeof networkSchema>;
