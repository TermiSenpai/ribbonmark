import { z } from "zod";
import { errorCodes, mediaCountsSchema, warningSchema, workInputSchema } from "./schemas.ts";

/**
 * `receiving` its files, or `fetching` them from a catalog, `reading` them, `ready` to be reviewed, `saving` what was decided, and the end:
 * `done` or `failed`. The server goes on with it when it starts again.
 */
export const importStates = [
  "receiving",
  "fetching",
  "reading",
  "ready",
  "saving",
  "done",
  "failed",
] as const;
export type ImportState = (typeof importStates)[number];

export const importFormats = ["epub", "docx", "markdown", "html", "text", "comic", "pdf", "package"] as const;
export type ImportFormat = (typeof importFormats)[number];

/** To read it in another program, only its pictures for the ones that read comics, to go on writing it as texts, or whole, to have it again in the app. */
export const exportFormats = ["epub", "cbz", "markdown", "package"] as const;
export type ExportFormat = (typeof exportFormats)[number];

export const importSummarySchema = z.object({
  id: z.string(),
  /** The file or the folder, or the first of them. */
  name: z.string(),
  /** How many more came with it. */
  others: z.number().int(),
  state: z.enum(importStates),
  /** 0..1, of what is being done now. */
  progress: z.number(),
  error: z.enum(errorCodes).nullable(),
  files: z.number().int(),
  chapters: z.number().int(),
  /** What it left in the library. */
  works: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      chapters: z.number().int(),
      /** Only when they were added to a work that was already there: the first of them. */
      firstAdded: z.string().optional(),
    }),
  ),
  updatedAt: z.iso.datetime(),
});
export type ImportSummary = z.infer<typeof importSummarySchema>;

/** A work that is already in the library and seems to be the same. */
export const duplicateSchema = z.object({
  workId: z.string(),
  title: z.string(),
  authors: z.array(z.string()),
  coverAssetId: z.string().nullable(),
  /** The very same file, or the same title and author. */
  reason: z.enum(["file", "title"]),
  /** False for the ones that are read from a folder: only their folder changes them. */
  replaceable: z.boolean(),
});
export type Duplicate = z.infer<typeof duplicateSchema>;

export const readChapterSchema = z.object({
  title: z.string().nullable(),
  words: z.number().int(),
  media: mediaCountsSchema,
});
export type ReadChapter = z.infer<typeof readChapterSchema>;

/** What came out of a file, or of the files that make a work together. */
export const importUnitSchema = z.object({
  name: z.string(),
  /** Why it could not be read. Then it has nothing else. */
  error: z.enum(errorCodes).nullable(),
  format: z.enum(importFormats).nullable(),
  /** Only what the file says. */
  work: workInputSchema.partial(),
  hasCover: z.boolean(),
  chapters: z.array(readChapterSchema),
  warnings: z.array(warningSchema),
  /** Text that opens every chapter, when they were divided with one, and how many times it was found. */
  pattern: z.string().nullable(),
  matches: z.number().int(),
  duplicates: z.array(duplicateSchema),
});
export type ImportUnit = z.infer<typeof importUnitSchema>;

/** A file that was sent, or a folder with everything in it. */
export const receivedSchema = z.object({ name: z.string(), files: z.number().int(), size: z.number() });
export type Received = z.infer<typeof receivedSchema>;

export const importDetailSchema = importSummarySchema.extend({
  /** Only until they are read. */
  received: z.array(receivedSchema),
  units: z.array(importUnitSchema),
});
export type ImportDetail = z.infer<typeof importDetailSchema>;

/** The text of a chapter that is not in the library yet, block by block, to see how it starts or to divide it. */
export const readTextSchema = z.object({
  title: z.string().nullable(),
  blocks: z.array(
    z.object({
      type: z.string(),
      text: z.string(),
      words: z.number().int(),
      /** Only in the blocks that have some. */
      media: mediaCountsSchema.optional(),
    }),
  ),
});
export type ReadText = z.infer<typeof readTextSchema>;

export const splitInputSchema = z.object({
  /** With `{number}` and `{title}` where they go. Null for the chapters that the file has. */
  pattern: z.string().trim().min(1).max(200).nullable(),
});

const place = z.number().int().min(0);
/** Blocks of a chapter of a unit, from one to another without including it. All of them if it does not say. */
export const chapterPartSchema = z.object({
  unit: place,
  chapter: place,
  from: place.optional(),
  to: place.optional(),
});
export type ChapterPart = z.infer<typeof chapterPartSchema>;

export const importPlanSchema = z.discriminatedUnion("type", [
  /** Everything goes to one work. */
  z.object({
    type: z.literal("one"),
    /** For a new work. */
    libraryId: z.string().optional(),
    target: z.discriminatedUnion("type", [
      z.object({ type: z.literal("new") }),
      /** After its last chapter. Its data stay as they are. */
      z.object({ type: z.literal("add"), workId: z.string() }),
      /** What has been read of it, and the notes, stay with the text that is still there. */
      z.object({ type: z.literal("replace"), workId: z.string() }),
    ]),
    /** Not needed to add chapters. */
    work: workInputSchema.nullable(),
    /** Unit whose cover is used, or the picture that was sent for it. */
    cover: z.union([z.object({ unit: place }), z.literal("sent")]).nullable(),
    firstNumber: z.union([z.literal(0), z.literal(1)]),
    chapters: z
      .array(
        z.object({ title: z.string().trim().max(300).nullable(), parts: z.array(chapterPartSchema).min(1) }),
      )
      .min(1)
      .max(20_000),
  }),
  /** A work from each unit, with the data of its file. The ones that are not here are left out. */
  z.object({
    type: z.literal("each"),
    libraryId: z.string().optional(),
    units: z.array(z.object({ unit: place, replace: z.string().optional() })).min(1),
  }),
]);
export type ImportPlan = z.infer<typeof importPlanSchema>;

/** Longest path of a file that is sent, with its folders. */
export const MAX_FILE_NAME = 500;
export const MAX_IMPORT_FILES = 20_000;
