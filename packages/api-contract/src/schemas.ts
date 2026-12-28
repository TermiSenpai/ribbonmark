import { documentSchema, locatorSchema } from "@app/content";
import { z } from "zod";

/** The server answers with codes. Turning them into sentences is up to the client. */
export const errorCodes = [
  "request.invalid",
  "request.forbiddenOrigin",
  "notFound",
  "folder.notFound",
  "folder.noChapters",
  "folder.alreadyLinked",
  "server.unexpected",
] as const;
export const errorSchema = z.object({ error: z.enum(errorCodes) });
export type ErrorCode = (typeof errorCodes)[number];

export const warningSchema = z.object({
  code: z.string(),
  detail: z.string().optional(),
  /** Chapter file the warning belongs to. */
  file: z.string().optional(),
});
export type Warning = z.infer<typeof warningSchema>;

const isoDate = z.iso.datetime();

export const readingSchema = z.object({
  chapterId: z.string(),
  chapterNumber: z.string(),
  chapterTitle: z.string().nullable(),
  /** 0..1 within that chapter. */
  chapterProgress: z.number(),
  /** The chapter was read to its end. */
  chapterFinished: z.boolean(),
  /** 0..1 over the words of the whole work. */
  workProgress: z.number(),
  readAt: isoDate,
});
export type Reading = z.infer<typeof readingSchema>;

export const chapterSummarySchema = z.object({
  id: z.string(),
  number: z.string(),
  title: z.string().nullable(),
  /** Who tells the chapter, if the text says it. */
  narrator: z.string().nullable(),
  words: z.number().int(),
  addedAt: isoDate,
  progress: z.number(),
  finished: z.boolean(),
});
export type ChapterSummary = z.infer<typeof chapterSummarySchema>;

export const workSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  authors: z.array(z.string()),
  language: z.string(),
  kind: z.string(),
  readingProfile: z.string(),
  status: z.string(),
  synopsis: z.string(),
  genres: z.array(z.string()),
  tags: z.array(z.string()),
  contentWarnings: z.array(z.string()),
  coverAssetId: z.string().nullable(),
  words: z.number().int(),
  chapterCount: z.number().int(),
  addedAt: isoDate,
  /** False while the linked folder cannot be read. What was already read from it stays. */
  available: z.boolean(),
  reading: readingSchema.nullable(),
  /** Chapters that appeared after the work was added, newest first. */
  newChapters: z.array(chapterSummarySchema),
});
export type WorkSummary = z.infer<typeof workSummarySchema>;

export const workDetailSchema = workSummarySchema.extend({
  chapters: z.array(chapterSummarySchema),
  warnings: z.array(warningSchema),
});
export type WorkDetail = z.infer<typeof workDetailSchema>;

export const chapterSchema = z.object({
  id: z.string(),
  workId: z.string(),
  number: z.string(),
  title: z.string().nullable(),
  revision: z.number().int(),
  words: z.number().int(),
  document: documentSchema,
  position: z.object({ locator: locatorSchema, readAt: isoDate, finished: z.boolean() }).nullable(),
  previousId: z.string().nullable(),
  nextId: z.string().nullable(),
});
export type Chapter = z.infer<typeof chapterSchema>;

export const positionInputSchema = z.object({
  locator: locatorSchema,
  /** When it was read, by the clock of the device. The most recent one wins. */
  readAt: isoDate,
  finished: z.boolean(),
});
export type PositionInput = z.infer<typeof positionInputSchema>;

export const readerSettingsSchema = z.object({
  theme: z.enum(["auto", "night", "black", "mist", "sepia", "paper"]).optional(),
  font: z.enum(["read", "ui"]).optional(),
  measure: z.number().min(45).max(85).optional(),
  lineHeight: z.number().min(1.3).max(2).optional(),
  paragraphs: z.enum(["spaced", "indented"]).optional(),
});
export type ReaderSettings = z.infer<typeof readerSettingsSchema>;

/** `all`, `kind:novel` or `work:<id>`. The closest scope wins. */
export const settingsScopeSchema = z.string().regex(/^(?:all|kind:[a-z-]+|work:[0-9a-f-]+)$/);
export const readerSettingsByScopeSchema = z.record(z.string(), readerSettingsSchema);
export type ReaderSettingsByScope = z.infer<typeof readerSettingsByScopeSchema>;

export const refreshResultSchema = z.object({ changed: z.boolean() });
