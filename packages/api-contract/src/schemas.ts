import { anchorSchema, documentSchema, locatorSchema } from "@app/content";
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

/** How many of each kind there are in a chapter or in a work. */
export const mediaCountsSchema = z.object({
  images: z.number().int(),
  animations: z.number().int(),
  videos: z.number().int(),
  audios: z.number().int(),
});
export type MediaCounts = z.infer<typeof mediaCountsSchema>;

/** The first three follow from what has been read. The others are chosen, until it is opened again. */
export const workStates = ["pending", "reading", "finished", "paused", "dropped"] as const;
export const workStateSchema = z.enum(workStates);
export type WorkState = z.infer<typeof workStateSchema>;
export const manualStateSchema = z.enum(["paused", "dropped"]);
export type ManualState = z.infer<typeof manualStateSchema>;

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
  media: mediaCountsSchema,
  addedAt: isoDate,
  /** It appeared after the work was added. */
  isNew: z.boolean(),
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
  originalTitle: z.string().nullable(),
  series: z.string().nullable(),
  seriesNumber: z.number().nullable(),
  year: z.number().int().nullable(),
  /** Minimum age, as "12", or the name of a rating. */
  ageRating: z.string().nullable(),
  coverAssetId: z.string().nullable(),
  words: z.number().int(),
  chapterCount: z.number().int(),
  addedAt: isoDate,
  /** False while the linked folder cannot be read. What was already read from it stays. */
  available: z.boolean(),
  state: workStateSchema,
  reading: readingSchema.nullable(),
  /** Chapter to open to go on: the first one not finished from where it was left. Null with all of them read. */
  next: z.object({ id: z.string(), number: z.string() }).nullable(),
  media: mediaCountsSchema,
  /** The last chapters that appeared after the work was added and have not been opened, newest first. */
  newChapters: z.array(chapterSummarySchema),
});
export type WorkSummary = z.infer<typeof workSummarySchema>;

export const workDetailSchema = workSummarySchema.extend({
  chapters: z.array(chapterSummarySchema),
  warnings: z.array(warningSchema),
  /** Its first lines, for when there is more to say than the synopsis. */
  excerpt: z.string().nullable(),
  /** Linked folder it is read from. */
  folder: z.string().nullable(),
  files: z.array(z.object({ path: z.string(), size: z.number().int(), modifiedAt: isoDate })),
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

export const markColors = ["yellow", "green", "blue", "pink"] as const;
export const markColorSchema = z.enum(markColors);
export type MarkColor = z.infer<typeof markColorSchema>;

const annotationFields = z.object({
  chapterId: z.string(),
  kind: z.enum(["highlight", "bookmark"]),
  /** Only highlights have one. */
  color: markColorSchema.nullable(),
  note: z.string().max(10_000),
  anchor: anchorSchema,
  createdAt: isoDate,
  /** By the clock of the device. The most recent change wins. */
  updatedAt: isoDate,
});
export const annotationInputSchema = annotationFields.refine(
  ({ kind, color }) => (kind === "highlight") === (color !== null),
);
export type AnnotationInput = z.infer<typeof annotationInputSchema>;

export const annotationSchema = annotationFields.extend({
  id: z.string(),
  /** False when its text is no longer in the chapter. It keeps the last text it had. */
  located: z.boolean(),
  workId: z.string(),
  workTitle: z.string(),
  chapterNumber: z.string(),
  chapterTitle: z.string().nullable(),
  /** False when the chapter is no longer in the work. */
  chapterAvailable: z.boolean(),
});
export type Annotation = z.infer<typeof annotationSchema>;

export const workStateInputSchema = z.object({ state: manualStateSchema.nullable() });
export const readChaptersInputSchema = z.object({
  chapterIds: z.array(z.string()).min(1).max(10_000),
  finished: z.boolean(),
});

export const albumItemSchema = z.object({
  chapterId: z.string(),
  chapterNumber: z.string(),
  blockId: z.string(),
  kind: z.enum(["image", "animation", "video", "audio"]),
  assetId: z.string(),
  /** Still picture of a video. */
  posterId: z.string().nullable(),
  title: z.string(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  spoiler: z.boolean(),
  /** The reading has already got to it. */
  reached: z.boolean(),
});
export type AlbumItem = z.infer<typeof albumItemSchema>;

const names = z.array(z.string().max(200)).max(100);
/** What a work must meet to be shown. Inside a field any value is enough; every field has to be met. */
export const workFilterSchema = z
  .object({
    states: z.array(workStateSchema),
    kinds: names,
    genres: names,
    tags: names,
    authors: names,
    languages: names,
    media: z.array(z.enum(["images", "videos", "audios"])),
    /** Reading time of the whole work. */
    maxMinutes: z.number().int().positive(),
  })
  .partial();
export type WorkFilter = z.infer<typeof workFilterSchema>;

export const listInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  /** With filters, the list fills itself. */
  rules: workFilterSchema.nullable(),
});
export type ListInput = z.infer<typeof listInputSchema>;
export const listWorksInputSchema = z.object({ workIds: z.array(z.string()).max(10_000) });
export const listSchema = listInputSchema.extend({
  id: z.string(),
  /** In the order they were given. Empty in an automatic list. */
  workIds: z.array(z.string()),
});
export type List = z.infer<typeof listSchema>;

export const libraryViews = ["grid", "list", "table"] as const;
export const librarySorts = ["recent", "added", "title", "author", "progress", "length"] as const;
export const preferencesSchema = z
  .object({
    library: z.object({ view: z.enum(libraryViews), sort: z.enum(librarySorts) }),
    /** New chapters up to this moment are no longer announced. */
    updatesSeenAt: isoDate,
    /** Series shown in the library as one work. */
    groupedSeries: z.array(z.string()).max(1000),
    /** Series that do not offer their next book at the end of one. */
    endingSeries: z.array(z.string()).max(1000),
    /** Shows in the album what has not been read yet. */
    albumShowsAll: z.boolean(),
    /** Searches the text only up to where it has been read. */
    searchWithinRead: z.boolean(),
  })
  .partial();
export type Preferences = z.infer<typeof preferencesSchema>;

const searchChapter = z.object({
  workId: z.string(),
  workTitle: z.string(),
  chapterId: z.string(),
  chapterNumber: z.string(),
  chapterTitle: z.string().nullable(),
});
export const searchResultSchema = z.object({
  chapters: z.array(searchChapter),
  passages: z.array(
    searchChapter.extend({
      blockId: z.string(),
      /** Where the match starts in the block, and the text around it. */
      offset: z.number().int(),
      before: z.string(),
      match: z.string(),
      after: z.string(),
    }),
  ),
});
export type SearchResult = z.infer<typeof searchResultSchema>;
export type Passage = SearchResult["passages"][number];

/** Widths a picture can be asked in. */
export const imageWidths = [160, 320, 640, 1280] as const;
