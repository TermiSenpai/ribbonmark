import {
  anchorSchema,
  documentSchema,
  locatorSchema,
  readingDirections,
  readingProfiles,
  workKinds,
  workStatuses,
} from "@app/content";
import { z } from "zod";
import { deviceSchema } from "./accounts.ts";
import { pastReadingSchema, reviewSchema } from "./activity.ts";

/** The server answers with codes. Turning them into sentences is up to the client. */
export const errorCodes = [
  "request.invalid",
  "request.forbiddenOrigin",
  "notFound",
  "folder.notFound",
  "folder.noChapters",
  "folder.alreadyLinked",
  "work.linked",
  "draft.conflict",
  "file.unsupported",
  "file.tooLarge",
  "import.damaged",
  "import.protected",
  "import.tooLarge",
  "import.unsupported",
  "import.nothing",
  "import.notReady",
  "account.required",
  "account.forbidden",
  "account.wrong",
  "account.wrongCode",
  "account.tooManyAttempts",
  "account.alreadySetUp",
  "account.nameTaken",
  "account.lastAdmin",
  "library.notEmpty",
  "extension.invalid",
  "extension.failed",
  "extension.tooSlow",
  "extension.noMemory",
  "extension.notAllowed",
  "extension.tooMany",
  "extension.unreachable",
  "extension.noAccess",
  "extension.changed",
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
  /** 0..1 over the words and the pages of the whole work. */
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
  /** Only in a chapter told by its pictures. */
  pages: z.number().int(),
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
  libraryId: z.string(),
  title: z.string(),
  authors: z.array(z.string()),
  language: z.string(),
  kind: z.string(),
  readingProfile: z.enum(readingProfiles).catch("flow"),
  readingDirection: z.enum(readingDirections).catch("ltr"),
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
  pages: z.number().int(),
  chapterCount: z.number().int(),
  addedAt: isoDate,
  /** False while the linked folder cannot be read. What was already read from it stays. */
  available: z.boolean(),
  /** It is written in the app, so it can be changed from it. The others are read from a folder. */
  written: z.boolean(),
  state: workStateSchema,
  reading: readingSchema.nullable(),
  /** Chapter to open to go on: the first one not finished from where it was left. Null with all of them read. */
  next: z.object({ id: z.string(), number: z.string() }).nullable(),
  media: mediaCountsSchema,
  /** What whoever reads it thinks of it, from 1 to 5. */
  rating: z.number().int().nullable(),
  /** The last chapters that appeared after the work was added and have not been opened, newest first. */
  newChapters: z.array(chapterSummarySchema),
});
export type WorkSummary = z.infer<typeof workSummarySchema>;

export const workDetailSchema = workSummarySchema.extend({
  chapters: z.array(chapterSummarySchema),
  warnings: z.array(warningSchema),
  review: reviewSchema.nullable(),
  /** Every other time it was read, the last one first. */
  readings: z.array(pastReadingSchema),
  /** Its first lines, for when there is more to say than the synopsis. */
  excerpt: z.string().nullable(),
  /** Linked folder it is read from. Without one, it is written here. */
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
  pages: z.number().int(),
  document: documentSchema,
  position: z.object({ locator: locatorSchema, readAt: isoDate, finished: z.boolean() }).nullable(),
  /** When it went back to not being read. A place saved before that no longer counts. */
  resetAt: isoDate.nullable(),
  /** The last chapter read after this one in the work, and what kind of device it was read on. */
  ahead: z
    .object({
      chapterId: z.string(),
      number: z.string(),
      readAt: isoDate,
      device: deviceSchema.shape.type.nullable(),
    })
    .nullable(),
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
  font: z.enum(["read", "ui", "dyslexia"]).optional(),
  measure: z.number().min(45).max(85).optional(),
  lineHeight: z.number().min(1.3).max(2).optional(),
  paragraphs: z.enum(["spaced", "indented"]).optional(),
  /** How a text moves: down the page, or in pages of one or two columns. */
  turning: z.enum(["scroll", "pages", "spread"]).optional(),
  /** Pages of pictures seen at once. By itself it depends on the screen. */
  pageView: z.enum(["auto", "one", "two"]).optional(),
  coverAlone: z.boolean().optional(),
  /** Without it, the one of the work. */
  direction: z.enum(readingDirections).optional(),
  fit: z.enum(["screen", "width", "height", "original"]).optional(),
  trim: z.boolean().optional(),
  /** Behind the pictures. The themes are for reading text. */
  backdrop: z.enum(["black", "night", "paper"]).optional(),
  /** Percentages. */
  brightness: z.number().min(40).max(110).optional(),
  contrast: z.number().min(50).max(150).optional(),
  greyscale: z.boolean().optional(),
  /** Pixels. */
  stripWidth: z.number().min(320).max(1200).optional(),
  stripGap: z.number().min(0).max(80).optional(),
});
export type ReaderSettings = z.infer<typeof readerSettingsSchema>;
/** Only what changes. Null takes it away, so that a broader scope decides. */
export type ReaderSettingsChanges = { [Name in keyof ReaderSettings]?: ReaderSettings[Name] | null };
export const readerSettingsChangesSchema = z.object(
  Object.fromEntries(
    Object.entries(readerSettingsSchema.shape).map(([name, field]) => [name, field.nullable()]),
  ),
) as unknown as z.ZodType<ReaderSettingsChanges>;

/** `all`, `kind:novel` or `work:<id>`. The closest scope wins. */
export const settingsScopeSchema = z.string().regex(/^(?:all|kind:[a-z-]+|work:[0-9a-f-]+)$/);
export const readerSettingsByScopeSchema = z.record(z.string(), readerSettingsSchema);
export type ReaderSettingsByScope = z.infer<typeof readerSettingsByScopeSchema>;

export const refreshResultSchema = z.object({ changed: z.boolean() });

export const markColors = ["yellow", "green", "blue", "pink"] as const;
export const markColorSchema = z.enum(markColors);
export type MarkColor = z.infer<typeof markColorSchema>;

export const annotationFields = z.object({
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
export const annotationInputSchema = annotationFields
  .extend({
    /** Dates of the versions of the note that this device has had. Another one was written somewhere else. */
    knows: z.array(isoDate).max(100).optional(),
  })
  .refine(({ kind, color }) => (kind === "highlight") === (color !== null));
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

/** What a chapter takes on a device, in bytes, and the version of it that there is now. */
export const chapterSizeSchema = z.object({
  id: z.string(),
  revision: z.number().int(),
  text: z.number().int(),
  pictures: z.number().int(),
  /** Videos too. */
  sounds: z.number().int(),
});
export type ChapterSize = z.infer<typeof chapterSizeSchema>;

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
    minRating: z.number().int().min(1).max(5),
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
export const librarySorts = ["recent", "added", "title", "author", "progress", "length", "rating"] as const;
/** What can be done in the reader with a key that can be changed. */
export const shortcutActions = [
  "back",
  "forward",
  "contents",
  "settings",
  "bookmark",
  "voice",
  "previousChapter",
  "nextChapter",
  "fullscreen",
  "animations",
] as const;
export type ShortcutAction = (typeof shortcutActions)[number];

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
    /** Without it only the place in every chapter is kept. */
    keepsHistory: z.boolean(),
    /** Minutes to read every day, for whoever wants a goal. */
    dailyGoal: z.number().int().min(5).max(600).nullable(),
    /** Shows how many days in a row something was read. */
    showsStreak: z.boolean(),

    // Notices only reach the devices where somebody asked for them.
    noticesChapters: z.boolean(),
    /** All the new chapters together, once a day. */
    noticesDaily: z.boolean(),
    noticesDownloads: z.boolean(),
    noticesImports: z.boolean(),
    /** Hour of the day to be reminded of reading. */
    reminderAt: z.number().int().min(0).max(23).nullable(),
    /** Hours of the day without notices. Null for none. */
    quietHours: z
      .object({ from: z.number().int().min(0).max(23), to: z.number().int().min(0).max(23) })
      .nullable(),

    colorMode: z.enum(["auto", "light", "dark"]),
    /** Of the app. The one of each work is among its data. */
    language: z.string().max(35),
    coverSize: z.enum(["small", "medium", "large"]),
    /** Page that the app opens at: the home, the library or the chapter that is being read. */
    startsAt: z.enum(["home", "library", "reading"]),
    showsCarousel: z.boolean(),
    /** Goes on to the next one without being touched. */
    turnsCarousel: z.boolean(),
    lessMotion: z.boolean(),
    /** Covers of works for adults are out of focus. */
    hidesSensitiveCovers: z.boolean(),

    /** What stays on screen when the bars of the reader are hidden. */
    shownWhileReading: z.enum(["nothing", "place", "time", "both"]),
    /** When a chapter counts as read: at its end, when the next one is opened, or only by hand. */
    finishesAt: z.enum(["end", "next", "never"]),
    keepsScreenOn: z.boolean(),
    /** Without it, the size of the letters is the same on every device. */
    sizeByDevice: z.boolean(),
    readerSizes: z.record(z.string(), z.object({ size: z.number().min(14).max(32) })),

    /** Whether animations move by themselves, when they are touched, or never. */
    animations: z.enum(["always", "touch", "still"]),
    autoplaysVideos: z.boolean(),
    showsSubtitles: z.boolean(),
    describesPictures: z.boolean(),
    savesData: z.boolean(),

    /** Percentage of the size of the interface. */
    interfaceSize: z.number().int().min(90).max(150),
    highContrast: z.boolean(),
    dyslexiaFont: z.boolean(),
    readingRuler: z.boolean(),
    largeTargets: z.boolean(),

    /** Sends the chosen words to other sites, that whoever reads decides. */
    looksUp: z.boolean(),
    /** Addresses with `{text}` where the words go. Empty without that button. */
    defineUrl: z.string().max(500),
    translateUrl: z.string().max(500),

    /** What the sides of the screen do, and the keys that go with it. */
    touchZones: z.enum(["normal", "oneHand", "leftHanded"]),
    /** Keys that were changed. */
    shortcuts: z.partialRecord(z.enum(shortcutActions), z.string().min(1).max(20)),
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

/** Pixels of each slice of a very tall picture. */
export const sliceHeight = 2048;

const shortText = z.string().trim().max(300);
const shortTexts = z.array(shortText.min(1)).max(100);

/** What is known about a work, as its author writes it. */
export const workInputSchema = z.object({
  title: shortText.min(1),
  originalTitle: shortText.nullable(),
  authors: shortTexts,
  language: z.string().regex(/^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$/),
  kind: z.enum(workKinds),
  readingProfile: z.enum(readingProfiles),
  readingDirection: z.enum(readingDirections),
  status: z.enum(workStatuses),
  synopsis: z.string().trim().max(10_000),
  genres: shortTexts,
  tags: shortTexts,
  contentWarnings: shortTexts,
  series: shortText.nullable(),
  seriesNumber: z.number().nullable(),
  year: z.number().int().min(-5000).max(9999).nullable(),
  ageRating: shortText.nullable(),
});
export type WorkInput = z.infer<typeof workInputSchema>;

export const newWorkSchema = workInputSchema
  .pick({ title: true, language: true, kind: true, authors: true })
  .extend({ libraryId: z.string().optional() });
export type NewWork = z.infer<typeof newWorkSchema>;

/** A work written in the app, for the list of what is being written. */
export const creationSchema = z.object({
  id: z.string(),
  title: z.string(),
  authors: z.array(z.string()),
  kind: z.string(),
  coverAssetId: z.string().nullable(),
  chapterCount: z.number().int(),
  words: z.number().int(),
  /** Chapters that readers can open, and chapters with changes that they cannot see yet. */
  published: z.number().int(),
  pending: z.number().int(),
  /** Chapter that was written last. */
  lastChapterId: z.string().nullable(),
  updatedAt: isoDate,
});
export type Creation = z.infer<typeof creationSchema>;

export const manuscriptSchema = z.object({
  id: z.string(),
  work: workInputSchema,
  coverAssetId: z.string().nullable(),
  chapters: z.array(
    z.object({
      id: z.string(),
      number: z.string(),
      title: z.string().nullable(),
      words: z.number().int(),
      published: z.boolean(),
      /** It has changes that readers do not see yet. */
      pending: z.boolean(),
    }),
  ),
});
export type Manuscript = z.infer<typeof manuscriptSchema>;

const chapterTitle = z.string().max(300).nullable();
const writtenDocument = z.object({ title: chapterTitle, document: documentSchema });

export const draftSchema = writtenDocument.extend({
  chapterId: z.string(),
  workId: z.string(),
  /** Goes up with every change, to notice when it was changed from somewhere else. */
  version: z.number().int(),
  /** Null when there is nothing to publish. */
  savedAt: isoDate.nullable(),
  published: z.boolean(),
});
export type Draft = z.infer<typeof draftSchema>;

export const draftInputSchema = writtenDocument.extend({
  /** The version it was written over. */
  baseVersion: z.number().int(),
  /** Replaces what is there even if it is not the version it was written over. That one goes to the history. */
  force: z.boolean().optional(),
  /** Keeps what it replaces in the history, whatever the time since the last one. */
  keepPrevious: z.boolean().optional(),
});
export type DraftInput = z.infer<typeof draftInputSchema>;
export const draftSavedSchema = z.object({ version: z.number().int(), savedAt: isoDate });
export type DraftSaved = z.infer<typeof draftSavedSchema>;

export const historyEntrySchema = z.object({
  id: z.string(),
  kind: z.enum(["published", "saved"]),
  words: z.number().int(),
  createdAt: isoDate,
});
export type HistoryEntry = z.infer<typeof historyEntrySchema>;
export const historyTextSchema = writtenDocument;
export type HistoryText = z.infer<typeof historyTextSchema>;

/** What the server takes in one file. */
export const MAX_FILE_BYTES = 2 * 1024 ** 3;
export const MAX_PICTURE_BYTES = 50 * 1024 ** 2;

export const uploadedFileSchema = z.object({
  kind: z.enum(["image", "video", "audio", "captions"]),
  src: z.string(),
  width: z.number().int().optional(),
  height: z.number().int().optional(),
  animated: z.boolean().optional(),
});
export type UploadedAsset = z.infer<typeof uploadedFileSchema>;

/** Days that something stays in the trash. */
export const TRASH_DAYS = 30;
export const trashItemSchema = z.object({
  type: z.enum(["work", "chapter"]),
  id: z.string(),
  title: z.string().nullable(),
  /** For a chapter, its number and its work. */
  number: z.string().nullable(),
  workTitle: z.string().nullable(),
  coverAssetId: z.string().nullable(),
  chapterCount: z.number().int(),
  words: z.number().int(),
  /** It is read from a folder, whose files are never touched. */
  linked: z.boolean(),
  removedAt: isoDate,
  /** When it will be deleted for good. */
  expiresAt: isoDate,
});
export type TrashItem = z.infer<typeof trashItemSchema>;

/** What a folder has, before adding it. */
export const folderPreviewSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("work"),
    path: z.string(),
    title: z.string(),
    authors: z.array(z.string()),
    chapters: z.number().int(),
    words: z.number().int(),
    warnings: z.array(warningSchema),
    linked: z.boolean(),
  }),
  /** A folder with a work in each of its folders. */
  z.object({
    type: z.literal("shelf"),
    path: z.string(),
    works: z.array(
      z.object({ path: z.string(), title: z.string(), chapters: z.number().int(), linked: z.boolean() }),
    ),
  }),
]);
export type FolderPreview = z.infer<typeof folderPreviewSchema>;

export const folderInputSchema = z.object({ path: z.string().min(1).max(1000) });
/** Its works go to the first library unless it says another. */
export const folderLinkSchema = folderInputSchema.extend({ libraryId: z.string().optional() });
export const folderListSchema = z.object({
  /** Null at the top, where the disks are. */
  path: z.string().nullable(),
  parent: z.string().nullable(),
  folders: z.array(z.object({ name: z.string(), path: z.string(), chapters: z.number().int() })),
});
export type FolderList = z.infer<typeof folderListSchema>;

/** Folders that are read, and what comes of them. */
export const watchedFolderSchema = z.object({
  id: z.string(),
  path: z.string(),
  libraryId: z.string(),
  /** Of its only work. Null in a folder with a work in each of its own, where the new ones come in too. */
  title: z.string().nullable(),
  works: z.number().int(),
  available: z.boolean(),
});
export type WatchedFolder = z.infer<typeof watchedFolderSchema>;
