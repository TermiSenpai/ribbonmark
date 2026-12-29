import { z } from "zod";
import { errorCodes } from "./schemas.ts";

const isoDate = z.iso.datetime();
const errorCode = z.enum(errorCodes);

/** What an extension asks to whoever administers. */
export const extensionSettingSchema = z.object({
  key: z.string(),
  label: z.string(),
  help: z.string().optional(),
  type: z.enum(["text", "password", "address", "switch", "choice"]),
  required: z.boolean(),
  options: z.array(z.object({ value: z.string(), label: z.string() })),
  /** Never the one of a password: only whether there is one, in `isSet`. */
  value: z.union([z.string(), z.boolean()]).nullable(),
  isSet: z.boolean(),
});
export type ExtensionSetting = z.infer<typeof extensionSettingSchema>;

/** `official` comes with the app. The others are of whoever wrote them. */
export const extensionOrigins = ["official", "repository", "file"] as const;
export type ExtensionOrigin = (typeof extensionOrigins)[number];

/** Minutes between two looks for new chapters. With 0, only when somebody asks. */
export const checkIntervals = [0, 360, 1440, 10_080] as const;
const checkEvery = z.union(checkIntervals.map((minutes) => z.literal(minutes)));

const about = {
  id: z.string(),
  name: z.string(),
  version: z.string(),
  description: z.string(),
  /** Where it can go, besides the addresses written in its settings. */
  hosts: z.array(z.string()),
};
export const extensionSchema = z.object({
  ...about,
  origin: z.enum(extensionOrigins),
  /** Name of the one it came from, while it is still there. */
  repository: z.string().nullable(),
  enabled: z.boolean(),
  /** Whether something that it needs is still to be written. */
  isComplete: z.boolean(),
  settings: z.array(extensionSettingSchema),
  /** It gives chapters, so a work of it can be followed. */
  canFollow: z.boolean(),
  followed: z.number().int(),
  checkEvery,
  /** A newer version in its repository. */
  update: z.string().nullable(),
});
export type Extension = z.infer<typeof extensionSchema>;

export const extensionChangesSchema = z.object({
  enabled: z.boolean().optional(),
  checkEvery: checkEvery.optional(),
  /** Only the ones that change. Null takes away what was written. */
  settings: z.record(z.string(), z.union([z.string().max(2000), z.boolean()]).nullable()).optional(),
});
export type ExtensionChanges = z.infer<typeof extensionChangesSchema>;

export const MAX_EXTENSION = 1024 * 1024;
export const extensionSourceSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("file"), code: z.string().min(1).max(MAX_EXTENSION) }),
  z.object({ type: z.literal("repository"), repositoryId: z.string(), extensionId: z.string() }),
]);
export type ExtensionSource = z.infer<typeof extensionSourceSchema>;

/** What somebody has to know before installing one. */
export const extensionPreviewSchema = z.object({
  ...about,
  /** Of its code: what is installed has to be what was seen. */
  sha256: z.string(),
  /** The version that is there now. */
  replaces: z.string().nullable(),
  /** The ones that the version of now does not ask for. */
  newHosts: z.array(z.string()),
  /** It will also go to the addresses that are written in its settings. */
  asksForAddress: z.boolean(),
});
export type ExtensionPreview = z.infer<typeof extensionPreviewSchema>;

export const repositorySchema = z.object({
  id: z.string(),
  url: z.string(),
  name: z.string(),
  extensions: z.array(z.object({ ...about, installed: z.string().nullable() })),
  checkedAt: isoDate,
  error: errorCode.nullable(),
});
export type ExtensionRepository = z.infer<typeof repositorySchema>;

/** An extension that is ready, as a place where works can be found. */
export const catalogSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  canBrowse: z.boolean(),
  canSearch: z.boolean(),
});
export type Catalog = z.infer<typeof catalogSchema>;

const card = {
  id: z.string(),
  title: z.string(),
  authors: z.array(z.string()),
  /** Address of the other place: `catalogPictureUrl` makes one for the browser. */
  cover: z.string().nullable(),
  text: z.string(),
  /** The one of the library that seems to be the same. */
  workId: z.string().nullable(),
};
export const catalogEntriesSchema = z.object({
  sections: z.array(z.object({ id: z.string(), title: z.string(), text: z.string() })),
  works: z.array(z.object(card)),
  next: z.string().nullable(),
});
export type CatalogEntries = z.infer<typeof catalogEntriesSchema>;

export const catalogWorkSchema = z.object({
  ...card,
  synopsis: z.string(),
  language: z.string().nullable(),
  kind: z.string().nullable(),
  status: z.string().nullable(),
  tags: z.array(z.string()),
  /** It is brought with one of them. */
  files: z.array(z.object({ name: z.string(), size: z.number().nullable() })),
  /** Without files, it is brought with these. */
  chapters: z.array(z.object({ title: z.string() })),
});
export type CatalogWork = z.infer<typeof catalogWorkSchema>;

export const bringInputSchema = z.object({
  work: z.string().min(1).max(2000),
  /** Place of the file in its list. Null to bring its chapters. */
  file: z.number().int().min(0).nullable(),
  /** The chapters that come out later are added by themselves. */
  follow: z.boolean(),
});
export type BringInput = z.infer<typeof bringInputSchema>;

/** Where the new chapters of a work come from. */
export const followingSchema = z.object({
  /** Name of the extension. */
  source: z.string(),
  /** Whether the extension can be used now. */
  active: z.boolean(),
  checkedAt: isoDate,
  error: errorCode.nullable(),
});
export type Following = z.infer<typeof followingSchema>;

/** A key with which another program reads the library of somebody. */
export const readingAppSchema = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: isoDate,
  lastUsedAt: isoDate.nullable(),
});
export type ReadingApp = z.infer<typeof readingAppSchema>;
export const readingAppInputSchema = z.object({ name: z.string().trim().min(1).max(60) });
/** The key is only shown once. */
export const newReadingAppSchema = readingAppSchema.extend({ key: z.string() });
export type NewReadingApp = z.infer<typeof newReadingAppSchema>;
/** Where the other programs find the library, from the root of the server. */
export const OPDS_PATH = "/opds";
