import { z } from "zod";
import {
  type ActivityOverview,
  type ActivityRange,
  activityOverviewSchema,
  type Review,
  type Session,
  type SessionInput,
  sessionSchema,
} from "./activity.ts";
import { ApiError } from "./error.ts";
import {
  type ExportFormat,
  type ImportDetail,
  type ImportPlan,
  type ImportSummary,
  importDetailSchema,
  importSummarySchema,
  type ReadText,
  readTextSchema,
} from "./imports.ts";
import {
  type PersonalData,
  type PersonalDataResult,
  personalDataResultSchema,
  personalDataSchema,
} from "./personal-data.ts";
import {
  type AlbumItem,
  type Annotation,
  type AnnotationInput,
  albumItemSchema,
  annotationSchema,
  type Chapter,
  type Creation,
  chapterSchema,
  creationSchema,
  type Draft,
  type DraftInput,
  type DraftSaved,
  draftSavedSchema,
  draftSchema,
  errorSchema,
  type FolderList,
  type FolderPreview,
  folderListSchema,
  folderPreviewSchema,
  type HistoryEntry,
  type HistoryText,
  historyEntrySchema,
  historyTextSchema,
  type imageWidths,
  type List,
  type ListInput,
  listSchema,
  type ManualState,
  type Manuscript,
  manuscriptSchema,
  type NewWork,
  type PositionInput,
  type Preferences,
  preferencesSchema,
  type ReaderSettings,
  type ReaderSettingsByScope,
  readerSettingsByScopeSchema,
  refreshResultSchema,
  type SearchResult,
  searchResultSchema,
  type TrashItem,
  trashItemSchema,
  type WatchedFolder,
  type WorkDetail,
  type WorkInput,
  type WorkSummary,
  watchedFolderSchema,
  workDetailSchema,
  workSummarySchema,
} from "./schemas.ts";

export const assetUrl = (assetId: string) => `/api/assets/${encodeURIComponent(assetId)}`;

/** The work as a file to take somewhere else. */
export const exportUrl = (workId: string, format: ExportFormat) =>
  `/api/works/${encodeURIComponent(workId)}/export?format=${format}`;

/** Cover that a file brings, before it is in the library. */
export const importCoverUrl = (importId: string, unit: number) =>
  `/api/imports/${encodeURIComponent(importId)}/units/${unit}/cover`;

/** First frame of an animation. */
export const stillUrl = (assetId: string) => `${assetUrl(assetId)}/still`;

/** The picture no wider than what it is shown at. */
export const sizedUrl = (assetId: string, width: (typeof imageWidths)[number]) =>
  `${assetUrl(assetId)}/size/${width}`;

/** Part of a very tall picture, counted from the top. Each one is `sliceHeight` tall. */
export const sliceUrl = (assetId: string, index: number) => `${assetUrl(assetId)}/slice/${index}`;

export type ApiClient = {
  listWorks(): Promise<WorkSummary[]>;
  getWork(id: string): Promise<WorkDetail>;
  getChapter(id: string): Promise<Chapter>;
  /** Null lets the state follow the reading again. */
  setWorkState(workId: string, state: ManualState | null): Promise<void>;
  markChapters(workId: string, chapterIds: string[], finished: boolean): Promise<void>;
  /** Pictures, videos and audios of a work, in reading order. */
  getAlbum(workId: string): Promise<AlbumItem[]>;
  listLists(): Promise<List[]>;
  /** Creates it or replaces it. The id is chosen here. */
  saveList(id: string, input: ListInput): Promise<void>;
  /** Sets which works are in a list, in order. */
  setListWorks(id: string, workIds: string[]): Promise<void>;
  deleteList(id: string): Promise<void>;
  getPreferences(): Promise<Preferences>;
  /** Changes only the ones given. */
  savePreferences(changes: Preferences): Promise<Preferences>;
  /** What someone has read, noted and chosen here. */
  exportPersonalData(): Promise<PersonalData>;
  /** Adds what comes from `exportPersonalData` to what is here. */
  importPersonalData(data: unknown): Promise<PersonalDataResult>;
  /** Titles of chapters and text. Works and notes are already here, so they are searched here. */
  search(query: string, options: { withinRead: boolean; signal?: AbortSignal }): Promise<SearchResult>;
  /** `keepalive` lets the request finish while the page is closing. */
  savePosition(chapterId: string, input: PositionInput, options?: { keepalive?: boolean }): Promise<void>;
  /** Time read each day, works finished and reading speed. */
  getActivity(): Promise<ActivityOverview>;
  /** The last one first. */
  listSessions(range?: ActivityRange): Promise<Session[]>;
  /** The id is chosen here, and it is sent again while the session grows. */
  saveSession(id: string, input: SessionInput, options?: { keepalive?: boolean }): Promise<void>;
  /** Without a range, all of it. The place in every chapter stays. */
  deleteActivity(range?: ActivityRange): Promise<void>;
  saveReview(workId: string, review: Review): Promise<void>;
  /** Keeps what was read of a work as an earlier reading, and leaves it as not read. */
  startAgain(workId: string): Promise<{ id: string }>;
  /** Goes back to an earlier reading, and forgets the one after it. */
  restoreReading(id: string): Promise<void>;
  /** Reads the linked folders again. */
  refreshLibrary(): Promise<{ changed: boolean }>;
  getReaderSettings(): Promise<ReaderSettingsByScope>;
  saveReaderSettings(scope: string, settings: ReaderSettings): Promise<ReaderSettingsByScope>;
  /** Highlights, notes and bookmarks of every work, in reading order. */
  listAnnotations(): Promise<Annotation[]>;
  /** Creates it or replaces it. The id is chosen here, so sending it twice does no harm. */
  saveAnnotation(id: string, input: AnnotationInput, options?: { keepalive?: boolean }): Promise<void>;
  deleteAnnotation(id: string): Promise<void>;

  /** The works written here, the last one written first. */
  listCreations(): Promise<Creation[]>;
  /** It has its first chapter from the start. */
  createWork(input: NewWork): Promise<{ id: string; chapterId: string }>;
  /** A work as its author sees it. */
  getManuscript(workId: string): Promise<Manuscript>;
  saveWorkData(workId: string, input: WorkInput): Promise<void>;
  saveCover(workId: string, assetId: string | null): Promise<void>;
  /** A work of its own, that can be written, with what can be read in another. */
  copyWork(workId: string, title: string): Promise<{ id: string }>;
  /** Sends it to the trash. */
  removeWork(workId: string): Promise<void>;
  /** Publishes every chapter with changes. */
  publishWork(workId: string): Promise<{ published: number }>;
  addChapter(workId: string, afterId?: string): Promise<{ id: string }>;
  orderChapters(workId: string, chapterIds: string[]): Promise<void>;
  removeChapter(chapterId: string): Promise<void>;
  getDraft(chapterId: string): Promise<Draft>;
  saveDraft(chapterId: string, input: DraftInput, options?: { keepalive?: boolean }): Promise<DraftSaved>;
  /** Goes back to what is published. */
  discardDraft(chapterId: string): Promise<void>;
  publishChapter(chapterId: string, version: number): Promise<{ version: number }>;
  getHistory(chapterId: string): Promise<HistoryEntry[]>;
  getHistoryText(chapterId: string, entryId: string): Promise<HistoryText>;
  listTrash(): Promise<TrashItem[]>;
  restore(type: TrashItem["type"], id: string): Promise<void>;
  deleteForever(type: TrashItem["type"], id: string): Promise<void>;
  emptyTrash(): Promise<void>;
  /** The last one first. */
  listImports(): Promise<ImportSummary[]>;
  getImport(importId: string): Promise<ImportDetail>;
  createImport(): Promise<{ id: string }>;
  /** Once all its files have been sent. */
  readImport(importId: string): Promise<void>;
  /** Takes out a file that was sent, or a whole folder. */
  removeImportFile(importId: string, name: string): Promise<void>;
  getImportText(importId: string, unit: number, chapter: number): Promise<ReadText>;
  /** Looks for the chapters again, with the text that opens each one. */
  splitImport(importId: string, unit: number, pattern: string | null): Promise<void>;
  finishImport(importId: string, plan: ImportPlan): Promise<void>;
  /** Also stops what is being done. */
  deleteImport(importId: string): Promise<void>;
  /** Folders of the server, to choose one. Without a path, where to begin. */
  browseFolders(path?: string): Promise<FolderList>;
  previewFolder(path: string): Promise<FolderPreview>;
  linkFolder(path: string): Promise<{ workIds: string[] }>;
  /** Folders whose new works are added by themselves. */
  listWatchedFolders(): Promise<WatchedFolder[]>;
  /** Its works stay. */
  stopWatchingFolder(id: string): Promise<void>;
};

const created = z.object({ id: z.string() });
const rangeQuery = (range: ActivityRange = {}) => {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(range)) if (value !== undefined) query.set(name, value);
  return query.size > 0 ? `?${query}` : "";
};
const newWorkResult = created.extend({ chapterId: z.string() });

export function createApiClient(fetcher: typeof fetch = (...args) => fetch(...args)): ApiClient {
  const send = async (
    method: string,
    path: string,
    body?: unknown,
    keepalive = false,
    signal?: AbortSignal,
  ) => {
    let response: Response;
    try {
      response = await fetcher(`/api${path}`, {
        method,
        keepalive,
        ...(signal ? { signal } : {}),
        ...(body === undefined
          ? {}
          : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ApiError("network");
    }
    if (response.ok) return response.status === 204 ? undefined : response.json();
    const parsed = errorSchema.safeParse(await response.json().catch(() => null));
    throw new ApiError(parsed.success ? parsed.data.error : "server.unexpected");
  };
  const id = encodeURIComponent;

  return {
    listWorks: async () => z.array(workSummarySchema).parse(await send("GET", "/works")),
    getWork: async (workId) => workDetailSchema.parse(await send("GET", `/works/${id(workId)}`)),
    getChapter: async (chapterId) => chapterSchema.parse(await send("GET", `/chapters/${id(chapterId)}`)),
    setWorkState: async (workId, state) => {
      await send("PUT", `/works/${id(workId)}/state`, { state });
    },
    markChapters: async (workId, chapterIds, finished) => {
      await send("PUT", `/works/${id(workId)}/chapters/read`, { chapterIds, finished });
    },
    getAlbum: async (workId) =>
      z.array(albumItemSchema).parse(await send("GET", `/works/${id(workId)}/media`)),
    listLists: async () => z.array(listSchema).parse(await send("GET", "/lists")),
    saveList: async (listId, input) => {
      await send("PUT", `/lists/${id(listId)}`, input);
    },
    setListWorks: async (listId, workIds) => {
      await send("PUT", `/lists/${id(listId)}/works`, { workIds });
    },
    deleteList: async (listId) => {
      await send("DELETE", `/lists/${id(listId)}`);
    },
    getPreferences: async () => preferencesSchema.parse(await send("GET", "/me/preferences")),
    savePreferences: async (changes) =>
      preferencesSchema.parse(await send("PATCH", "/me/preferences", changes)),
    exportPersonalData: async () => personalDataSchema.parse(await send("GET", "/me/data")),
    importPersonalData: async (data) => personalDataResultSchema.parse(await send("POST", "/me/data", data)),
    search: async (query, { withinRead, signal }) =>
      searchResultSchema.parse(
        await send("GET", `/search?q=${id(query)}&read=${withinRead}`, undefined, false, signal),
      ),
    savePosition: async (chapterId, input, options) => {
      await send("PUT", `/chapters/${id(chapterId)}/position`, input, options?.keepalive);
    },
    getActivity: async () => activityOverviewSchema.parse(await send("GET", "/me/activity")),
    listSessions: async (range) =>
      z.array(sessionSchema).parse(await send("GET", `/me/activity/sessions${rangeQuery(range)}`)),
    saveSession: async (sessionId, input, options) => {
      await send("PUT", `/me/activity/sessions/${id(sessionId)}`, input, options?.keepalive);
    },
    deleteActivity: async (range) => {
      await send("DELETE", `/me/activity${rangeQuery(range)}`);
    },
    saveReview: async (workId, review) => {
      await send("PUT", `/works/${id(workId)}/review`, review);
    },
    startAgain: async (workId) => created.parse(await send("POST", `/works/${id(workId)}/readings`)),
    restoreReading: async (readingId) => {
      await send("POST", `/me/readings/${id(readingId)}/restore`);
    },
    refreshLibrary: async () => refreshResultSchema.parse(await send("POST", "/library/refresh")),
    getReaderSettings: async () =>
      readerSettingsByScopeSchema.parse(await send("GET", "/me/reader-settings")),
    saveReaderSettings: async (scope, settings) =>
      readerSettingsByScopeSchema.parse(await send("PUT", `/me/reader-settings/${id(scope)}`, settings)),
    listAnnotations: async () => z.array(annotationSchema).parse(await send("GET", "/annotations")),
    saveAnnotation: async (annotationId, input, options) => {
      await send("PUT", `/annotations/${id(annotationId)}`, input, options?.keepalive);
    },
    deleteAnnotation: async (annotationId) => {
      await send("DELETE", `/annotations/${id(annotationId)}`);
    },

    listCreations: async () => z.array(creationSchema).parse(await send("GET", "/creations")),
    createWork: async (input) => newWorkResult.parse(await send("POST", "/works", input)),
    getManuscript: async (workId) =>
      manuscriptSchema.parse(await send("GET", `/works/${id(workId)}/manuscript`)),
    saveWorkData: async (workId, input) => {
      await send("PUT", `/works/${id(workId)}/data`, input);
    },
    saveCover: async (workId, assetId) => {
      await send("PUT", `/works/${id(workId)}/cover`, { assetId });
    },
    copyWork: async (workId, title) =>
      created.parse(await send("POST", `/works/${id(workId)}/copy`, { title })),
    removeWork: async (workId) => {
      await send("DELETE", `/works/${id(workId)}`);
    },
    publishWork: async (workId) =>
      z.object({ published: z.number() }).parse(await send("POST", `/works/${id(workId)}/publish`)),
    addChapter: async (workId, afterId) =>
      created.parse(await send("POST", `/works/${id(workId)}/chapters`, afterId ? { afterId } : {})),
    orderChapters: async (workId, chapterIds) => {
      await send("PUT", `/works/${id(workId)}/chapters/order`, { chapterIds });
    },
    removeChapter: async (chapterId) => {
      await send("DELETE", `/chapters/${id(chapterId)}`);
    },
    getDraft: async (chapterId) => draftSchema.parse(await send("GET", `/chapters/${id(chapterId)}/draft`)),
    saveDraft: async (chapterId, input, options) =>
      draftSavedSchema.parse(
        await send("PUT", `/chapters/${id(chapterId)}/draft`, input, options?.keepalive),
      ),
    discardDraft: async (chapterId) => {
      await send("DELETE", `/chapters/${id(chapterId)}/draft`);
    },
    publishChapter: async (chapterId, version) =>
      z
        .object({ version: z.number() })
        .parse(await send("POST", `/chapters/${id(chapterId)}/publish`, { version })),
    getHistory: async (chapterId) =>
      z.array(historyEntrySchema).parse(await send("GET", `/chapters/${id(chapterId)}/history`)),
    getHistoryText: async (chapterId, entryId) =>
      historyTextSchema.parse(await send("GET", `/chapters/${id(chapterId)}/history/${id(entryId)}`)),
    listImports: async () => z.array(importSummarySchema).parse(await send("GET", "/imports")),
    getImport: async (importId) => importDetailSchema.parse(await send("GET", `/imports/${id(importId)}`)),
    createImport: async () => created.parse(await send("POST", "/imports")),
    readImport: async (importId) => {
      await send("POST", `/imports/${id(importId)}/read`);
    },
    removeImportFile: async (importId, name) => {
      await send("DELETE", `/imports/${id(importId)}/files?name=${encodeURIComponent(name)}`);
    },
    getImportText: async (importId, unit, chapter) =>
      readTextSchema.parse(await send("GET", `/imports/${id(importId)}/units/${unit}/chapters/${chapter}`)),
    splitImport: async (importId, unit, pattern) => {
      await send("POST", `/imports/${id(importId)}/units/${unit}/split`, { pattern });
    },
    finishImport: async (importId, plan) => {
      await send("POST", `/imports/${id(importId)}/finish`, plan);
    },
    deleteImport: async (importId) => {
      await send("DELETE", `/imports/${id(importId)}`);
    },
    listTrash: async () => z.array(trashItemSchema).parse(await send("GET", "/trash")),
    restore: async (type, itemId) => {
      await send("POST", `/trash/${type}/${id(itemId)}/restore`);
    },
    deleteForever: async (type, itemId) => {
      await send("DELETE", `/trash/${type}/${id(itemId)}`);
    },
    emptyTrash: async () => {
      await send("DELETE", "/trash");
    },
    browseFolders: async (path) =>
      folderListSchema.parse(await send("GET", `/folders/browse${path ? `?path=${id(path)}` : ""}`)),
    previewFolder: async (path) =>
      folderPreviewSchema.parse(await send("POST", "/folders/preview", { path })),
    linkFolder: async (path) =>
      z.object({ workIds: z.array(z.string()) }).parse(await send("POST", "/folders/link", { path })),
    listWatchedFolders: async () => z.array(watchedFolderSchema).parse(await send("GET", "/folders")),
    stopWatchingFolder: async (folderId) => {
      await send("DELETE", `/folders/${id(folderId)}`);
    },
  };
}
