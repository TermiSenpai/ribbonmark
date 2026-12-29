import {
  type AlbumItem,
  type AnnotationInput,
  type Device,
  type ErrorCode,
  type EventCode,
  type EventLevel,
  type Extension,
  type ExtensionOrigin,
  FIRST_LIBRARY,
  type ImportFormat,
  type ImportPlan,
  type ImportState,
  type ImportSummary,
  type ManualState,
  type NoticeAddress,
  type Preferences,
  type ReaderSettings,
  type Role,
  type TaskKind,
  type TaskState,
  type Warning,
  type WorkFilter,
} from "@app/api-contract";
import type { Anchor, ContentDocument, Locator, ReadingDirection, ReadingProfile } from "@app/content";
import type { Description, Repository, SettingValues } from "@app/extension-sdk";
import { index, integer, primaryKey, real, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";

const id = () => text("id").primaryKey();
const time = (name: string) => integer(name, { mode: "timestamp_ms" });
const strings = (name: string) => text(name, { mode: "json" }).$type<string[]>().notNull();

export const users = sqliteTable("users", {
  id: id(),
  name: text("name").notNull(),
  /** The name without capitals: nobody has the one of another person. Null until the account is made. */
  nameKey: text("name_key").unique(),
  passwordHash: text("password_hash"),
  passwordChangedAt: time("password_changed_at"),
  role: text("role").$type<Role>().notNull().default("reader"),
  /** Only sees works recommended for this age or less. */
  maxAge: integer("max_age"),
  createdAt: time("created_at").notNull(),
  lastSeenAt: time("last_seen_at"),
});

/** Every device where someone came in. */
export const sessions = sqliteTable(
  "sessions",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** What the browser keeps is the token; here, only what is needed to recognise it. */
    tokenHash: text("token_hash").notNull().unique(),
    device: text("device", { mode: "json" }).$type<Device>().notNull(),
    /** It is still there when the browser is closed. */
    kept: integer("kept", { mode: "boolean" }).notNull(),
    createdAt: time("created_at").notNull(),
    lastSeenAt: time("last_seen_at").notNull(),
    expiresAt: time("expires_at").notNull(),
  },
  (table) => [index("sessions_by_user").on(table.userId)],
);

/** A link to make an account, or to choose another password for the one of `userId`. It is good only once. */
export const invitations = sqliteTable("invitations", {
  id: id(),
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
  /** As it is, because the link can be copied again. It opens nothing that was not decided on making it. */
  token: text("token").notNull().unique(),
  role: text("role").$type<Role>().notNull(),
  maxAge: integer("max_age"),
  libraryIds: strings("library_ids"),
  createdAt: time("created_at").notNull(),
  expiresAt: time("expires_at").notNull(),
});

/** Groups of works. Each one decides who sees them. */
export const libraries = sqliteTable("libraries", {
  id: id(),
  name: text("name").notNull(),
  createdAt: time("created_at").notNull(),
});
/** The one that is always there. What existed before there were libraries is in it. */
export { FIRST_LIBRARY };

/** Whoever administers sees them all, and is not here. */
export const libraryAccess = sqliteTable(
  "library_access",
  {
    libraryId: text("library_id")
      .notNull()
      .references(() => libraries.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.libraryId, table.userId] })],
);

/** What the server does by itself, the last time of each thing. */
export const tasks = sqliteTable("tasks", {
  kind: text("kind").$type<TaskKind>().primaryKey(),
  state: text("state").$type<TaskState>().notNull(),
  /** Things that changed, or bytes in a copy. */
  amount: integer("amount"),
  error: text("error").$type<ErrorCode>(),
  startedAt: time("started_at").notNull(),
  finishedAt: time("finished_at"),
});

/** What happened in the server. Never titles, nor what anyone reads. */
export const events = sqliteTable("events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  at: time("at").notNull(),
  level: text("level").$type<EventLevel>().notNull(),
  code: text("code").$type<EventCode>().notNull(),
  amount: integer("amount"),
  detail: text("detail"),
});

export const works = sqliteTable(
  "works",
  {
    id: id(),
    libraryId: text("library_id").notNull().default(FIRST_LIBRARY),
    title: text("title").notNull(),
    authors: strings("authors"),
    language: text("language").notNull(),
    kind: text("kind").notNull(),
    readingProfile: text("reading_profile").$type<ReadingProfile>().notNull(),
    readingDirection: text("reading_direction").$type<ReadingDirection>().notNull().default("ltr"),
    status: text("status").notNull(),
    synopsis: text("synopsis").notNull(),
    genres: strings("genres"),
    tags: strings("tags"),
    contentWarnings: strings("content_warnings"),
    originalTitle: text("original_title"),
    series: text("series"),
    seriesNumber: real("series_number"),
    year: integer("year"),
    ageRating: text("age_rating"),
    coverAssetId: text("cover_asset_id"),
    createdAt: time("created_at").notNull(),
    /** In the trash since then. */
    removedAt: time("removed_at"),
  },
  (table) => [index("works_by_library").on(table.libraryId)],
);

/** Folders written with other programs. The app reads them and never changes them. */
export const linkedFolders = sqliteTable("linked_folders", {
  workId: text("work_id")
    .primaryKey()
    .references(() => works.id, { onDelete: "cascade" }),
  path: text("path").notNull().unique(),
  available: integer("available", { mode: "boolean" }).notNull(),
  warnings: text("warnings", { mode: "json" }).$type<Warning[]>().notNull(),
});

/** Folders where every folder inside is a work. The new ones are linked by themselves. */
export const watchedFolders = sqliteTable("watched_folders", {
  id: id(),
  path: text("path").notNull().unique(),
  /** Where its works go. */
  libraryId: text("library_id").notNull().default(FIRST_LIBRARY),
  createdAt: time("created_at").notNull(),
});

/** What the server has to remember about itself. */
export const serverSettings = sqliteTable("server_settings", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).$type<unknown>().notNull(),
});

/** Media already copied from a folder, so that unchanged files are not read again. */
export const sourceFiles = sqliteTable(
  "source_files",
  {
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    path: text("path").notNull(),
    size: integer("size").notNull(),
    modifiedMs: real("modified_ms").notNull(),
    assetId: text("asset_id")
      .notNull()
      .references(() => assets.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.workId, table.path] })],
);

export const assets = sqliteTable(
  "assets",
  {
    id: id(),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    sha256: text("sha256").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    width: integer("width"),
    height: integer("height"),
    animated: integer("animated", { mode: "boolean" }).notNull(),
    createdAt: time("created_at").notNull(),
  },
  (table) => [unique("assets_work_content").on(table.workId, table.sha256)],
);

export const chapters = sqliteTable(
  "chapters",
  {
    id: id(),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    number: text("number").notNull(),
    sort: real("sort").notNull(),
    title: text("title"),
    narrator: text("narrator"),
    sourceFile: text("source_file"),
    sourceSize: integer("source_size"),
    sourceModifiedMs: real("source_modified_ms"),
    /** Media the file asks for, by path, and the asset found for each one. */
    sourceMedia: text("source_media", { mode: "json" }).$type<Record<string, string | null>>().notNull(),
    /** Version of the importer that read the file. */
    importVersion: integer("import_version").notNull().default(0),
    warnings: text("warnings", { mode: "json" }).$type<Warning[]>().notNull(),
    /** The one that is read. 0 for a chapter that was never published. */
    revision: integer("revision").notNull(),
    /** Grows with every change of its draft, also after publishing it. */
    draftVersion: integer("draft_version").notNull().default(0),
    words: integer("words").notNull(),
    /** Only in a chapter told by its pictures. */
    pages: integer("pages").notNull().default(0),
    /** Revision whose text and media can be searched. */
    indexedRevision: integer("indexed_revision").notNull().default(0),
    /** The chapter was already there when the work was added. */
    initial: integer("initial", { mode: "boolean" }).notNull(),
    createdAt: time("created_at").notNull(),
    /** Its file is gone, or it is in the trash. Its text and reading position stay in case it returns. */
    removedAt: time("removed_at"),
  },
  (table) => [index("chapters_by_work").on(table.workId, table.sort)],
);

/** Never updated: a change in the text adds a row. */
export const chapterRevisions = sqliteTable(
  "chapter_revisions",
  {
    chapterId: text("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    /** Null also in the revisions made before titles were kept with them. */
    title: text("title"),
    document: text("document", { mode: "json" }).$type<ContentDocument>().notNull(),
    createdAt: time("created_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.chapterId, table.revision] })],
);

const written = {
  title: text("title"),
  document: text("document", { mode: "json" }).$type<ContentDocument>().notNull(),
  words: integer("words").notNull(),
};

/** What has been written in a chapter and is not published. */
export const drafts = sqliteTable("drafts", {
  chapterId: text("chapter_id")
    .primaryKey()
    .references(() => chapters.id, { onDelete: "cascade" }),
  ...written,
  updatedAt: time("updated_at").notNull(),
});

/** Copies of the draft made now and then while it is written. */
export const chapterSnapshots = sqliteTable(
  "chapter_snapshots",
  {
    id: id(),
    chapterId: text("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    ...written,
    createdAt: time("created_at").notNull(),
  },
  (table) => [index("snapshots_by_chapter").on(table.chapterId, table.createdAt)],
);

export const readingPositions = sqliteTable(
  "reading_positions",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    chapterId: text("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    locator: text("locator", { mode: "json" }).$type<Locator>().notNull(),
    readAt: time("read_at").notNull(),
    finishedAt: time("finished_at"),
    /** What it was read on. */
    device: text("device").$type<Device["type"]>(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.chapterId] })],
);

/** Chapters that went back to not being read, and when. A device may still remember the place. */
export const readingResets = sqliteTable(
  "reading_resets",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    chapterId: text("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    resetAt: time("reset_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.chapterId] })],
);

/** Every time a chapter was open and being read. */
export const readingSessions = sqliteTable(
  "reading_sessions",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    chapterId: text("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    /** By the clock of the device, as "2026-12-28". */
    day: text("day").notNull(),
    startedAt: time("started_at").notNull(),
    updatedAt: time("updated_at").notNull(),
    seconds: integer("seconds").notNull(),
    words: integer("words").notNull(),
    pages: integer("pages").notNull(),
    /** The end of the chapter was reached in it. */
    finished: integer("finished", { mode: "boolean" }).notNull(),
  },
  (table) => [
    index("sessions_by_day").on(table.userId, table.day),
    index("sessions_by_chapter").on(table.chapterId),
  ],
);

/** Earlier times that a work was read. The one in course is in `reading_positions`. */
export const pastReadings = sqliteTable(
  "past_readings",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    startedAt: time("started_at").notNull(),
    finishedAt: time("finished_at"),
    /** When the next one began. */
    endedAt: time("ended_at").notNull(),
    positions: text("positions", { mode: "json" }).$type<PastPosition[]>().notNull(),
  },
  (table) => [index("past_readings_by_work").on(table.userId, table.workId)],
);
/** Dates in milliseconds. */
export type PastPosition = { chapterId: string; locator: Locator; readAt: number; finishedAt: number | null };

export const reviews = sqliteTable(
  "reviews",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    rating: integer("rating"),
    text: text("text").notNull(),
    updatedAt: time("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.workId] })],
);

/** Highlights, with or without a note, and bookmarks. */
export const annotations = sqliteTable(
  "annotations",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    chapterId: text("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    kind: text("kind").$type<AnnotationInput["kind"]>().notNull(),
    color: text("color").$type<AnnotationInput["color"]>(),
    note: text("note").notNull(),
    /** Where it is in the last version of the chapter that has its text. */
    anchor: text("anchor", { mode: "json" }).$type<Anchor>().notNull(),
    located: integer("located", { mode: "boolean" }).notNull(),
    createdAt: time("created_at").notNull(),
    updatedAt: time("updated_at").notNull(),
  },
  (table) => [
    index("annotations_by_chapter").on(table.chapterId),
    index("annotations_by_user").on(table.userId),
  ],
);

export const readerSettings = sqliteTable(
  "reader_settings",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    scope: text("scope").notNull(),
    values: text("values", { mode: "json" }).$type<ReaderSettings>().notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.scope] })],
);

/**
 * Text of every chapter, block by block. `search_index` is an FTS5 table over `title` and `text`, kept
 * in step by the triggers of its migration. The title of the chapter is one more row, without text.
 */
export const searchBlocks = sqliteTable(
  "search_blocks",
  {
    id: integer("id").primaryKey(),
    chapterId: text("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    blockId: text("block_id").notNull(),
    type: text("type").notNull(),
    /** 0..1, where it starts in the chapter. */
    progress: real("progress").notNull(),
    title: text("title").notNull(),
    text: text("text").notNull(),
  },
  (table) => [index("search_blocks_by_chapter").on(table.chapterId)],
);

/** Pictures, animations, videos and audios of the current text of every chapter. */
export const chapterMedia = sqliteTable(
  "chapter_media",
  {
    chapterId: text("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    blockId: text("block_id").notNull(),
    kind: text("kind").$type<AlbumItem["kind"]>().notNull(),
    assetId: text("asset_id").notNull(),
    posterId: text("poster_id"),
    title: text("title").notNull(),
    width: integer("width"),
    height: integer("height"),
    progress: real("progress").notNull(),
    spoiler: integer("spoiler", { mode: "boolean" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.chapterId, table.position] })],
);

/** What cannot be told from the reading: that someone left a work for later, or for good. */
export const workStates = sqliteTable(
  "work_states",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    state: text("state").$type<ManualState>().notNull(),
    updatedAt: time("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.workId] })],
);

export const lists = sqliteTable(
  "lists",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Filters of an automatic list. Null when its works are chosen by hand. */
    rules: text("rules", { mode: "json" }).$type<WorkFilter>(),
    createdAt: time("created_at").notNull(),
  },
  (table) => [index("lists_by_user").on(table.userId)],
);

export const listWorks = sqliteTable(
  "list_works",
  {
    listId: text("list_id")
      .notNull()
      .references(() => lists.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
  },
  (table) => [primaryKey({ columns: [table.listId, table.workId] })],
);

export const preferences = sqliteTable("preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  values: text("values", { mode: "json" }).$type<Preferences>().notNull(),
});

/** When someone changed or deleted each thing for the last time. What an old device says later does not count. */
export const changes = sqliteTable(
  "changes",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** `state:<work>`, `review:<work>`, `preference:<name>`, `reader:<scope>:<name>` or `note:<id>`. */
    what: text("what").notNull(),
    changedAt: time("changed_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.what] })],
);

/** Devices where somebody asked for notices, and what each one has been told. It ends with its session. */
export const noticeDevices = sqliteTable("notice_devices", {
  sessionId: text("session_id")
    .primaryKey()
    .references(() => sessions.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull(),
  keys: text("keys", { mode: "json" }).$type<NoticeAddress["keys"]>().notNull(),
  timeZone: text("time_zone").notNull(),
  /** What came to the library before this is known. */
  chaptersAt: time("chapters_at").notNull(),
  /** Days of the device, as "2026-12-28". */
  chaptersDay: text("chapters_day"),
  reminderDay: text("reminder_day"),
  importsAt: time("imports_at").notNull(),
});

/** Files on their way to the library. What was read of them waits in a folder of its own until it is saved. */
export const imports = sqliteTable("imports", {
  id: id(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  state: text("state").$type<ImportState>().notNull(),
  progress: real("progress").notNull().default(0),
  error: text("error").$type<ErrorCode>(),
  chapters: integer("chapters").notNull().default(0),
  /** Null when somebody sent the files. */
  source: text("source", { mode: "json" }).$type<ImportSource>(),
  /** What was decided, to go on with it if the server stops. */
  plan: text("plan", { mode: "json" }).$type<ImportPlan>(),
  works: text("works", { mode: "json" }).$type<ImportSummary["works"]>().notNull(),
  createdAt: time("created_at").notNull(),
  updatedAt: time("updated_at").notNull(),
});

/** What has to be brought from a catalog. */
export type ImportSource = {
  extensionId: string;
  /** Name that the catalog gives to the work. */
  work: string;
  title: string;
  /** File to bring, or the names of the chapters. */
  file: { name: string; url: string } | null;
  chapters: { id: string; title: string }[];
  follow: boolean;
  /** Work of the library that waits for these chapters. Then nobody reviews them. */
  addTo: string | null;
};

export const importFiles = sqliteTable(
  "import_files",
  {
    importId: text("import_id")
      .notNull()
      .references(() => imports.id, { onDelete: "cascade" }),
    /** Also the name that it has in the folder of the import. */
    position: integer("position").notNull(),
    /** With its folders, when a whole folder was sent. */
    name: text("name").notNull(),
    size: integer("size").notNull(),
    sha256: text("sha256").notNull(),
    /** A picture chosen as cover, not something to read. */
    isCover: integer("is_cover", { mode: "boolean" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.importId, table.position] })],
);

/** Files that a work came from, as they were. They are kept with the media. */
export const workSources = sqliteTable(
  "work_sources",
  {
    id: id(),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    format: text("format").$type<ImportFormat>().notNull(),
    sha256: text("sha256").notNull(),
    size: integer("size").notNull(),
    createdAt: time("created_at").notNull(),
  },
  (table) => [index("work_sources_by_work").on(table.workId), index("work_sources_by_file").on(table.sha256)],
);

/** Programs that bring works from other places. Their code is here so that the copies have it. */
export const extensions = sqliteTable("extensions", {
  id: id(),
  code: text("code").notNull(),
  sha256: text("sha256").notNull(),
  description: text("description", { mode: "json" }).$type<Description>().notNull(),
  origin: text("origin").$type<ExtensionOrigin>().notNull(),
  repositoryId: text("repository_id").references(() => extensionRepositories.id, { onDelete: "set null" }),
  enabled: integer("enabled", { mode: "boolean" }).notNull(),
  settings: text("settings", { mode: "json" }).$type<SettingValues>().notNull(),
  /** Minutes. 0 for never. */
  checkEvery: integer("check_every").$type<Extension["checkEvery"]>().notNull().default(1440),
  installedAt: time("installed_at").notNull(),
});

/** Lists of extensions that somebody publishes. */
export const extensionRepositories = sqliteTable("extension_repositories", {
  id: id(),
  url: text("url").notNull().unique(),
  list: text("list", { mode: "json" }).$type<Repository>().notNull(),
  checkedAt: time("checked_at").notNull(),
  error: text("error").$type<ErrorCode>(),
});

/** Works whose new chapters are added by themselves. */
export const followedWorks = sqliteTable("followed_works", {
  workId: text("work_id")
    .primaryKey()
    .references(() => works.id, { onDelete: "cascade" }),
  extensionId: text("extension_id")
    .notNull()
    .references(() => extensions.id, { onDelete: "cascade" }),
  /** Name that the catalog gives to the work. */
  remoteId: text("remote_id").notNull(),
  /** Whoever asked for it. */
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  /** Chapters of the catalog that are already here, or that were left out. */
  known: strings("known"),
  checkedAt: time("checked_at").notNull(),
  error: text("error").$type<ErrorCode>(),
});

/** Other programs that read the library of somebody. */
export const readingApps = sqliteTable(
  "reading_apps",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    createdAt: time("created_at").notNull(),
    lastUsedAt: time("last_used_at"),
  },
  (table) => [index("reading_apps_by_user").on(table.userId)],
);
