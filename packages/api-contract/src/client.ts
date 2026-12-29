import { z } from "zod";
import {
  type Accept,
  type Account,
  type AccountDetail,
  accountDetailSchema,
  accountSchema,
  type Invitation,
  type InvitationGreeting,
  invitationGreetingSchema,
  invitationSchema,
  type Library,
  type LibraryDetail,
  libraryDetailSchema,
  librarySchema,
  type PasswordChange,
  type Permissions,
  type Person,
  personSchema,
  type SessionState,
  type Setup,
  type SignIn,
  sessionStateSchema,
} from "./accounts.ts";
import {
  type ActivityOverview,
  type ActivityRange,
  activityOverviewSchema,
  type Review,
  type Session,
  type SessionInput,
  sessionSchema,
} from "./activity.ts";
import {
  type AdminOverview,
  adminOverviewSchema,
  type Backup,
  backupSchema,
  eventSchema,
  type Network,
  networkSchema,
  type ServerEvent,
  type ServerSettings,
  serverSettingsSchema,
  type Task,
  type TaskKind,
  taskSchema,
} from "./admin.ts";
import { ApiError } from "./error.ts";
import {
  type BringInput,
  type Catalog,
  type CatalogEntries,
  type CatalogWork,
  catalogEntriesSchema,
  catalogSchema,
  catalogWorkSchema,
  type Extension,
  type ExtensionChanges,
  type ExtensionPreview,
  type ExtensionRepository,
  type ExtensionSource,
  extensionPreviewSchema,
  extensionSchema,
  type Following,
  followingSchema,
  type NewReadingApp,
  newReadingAppSchema,
  type ReadingApp,
  readingAppSchema,
  repositorySchema,
} from "./extensions.ts";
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
import { type NoticeAddress, type NoticeStatus, noticeStatusSchema } from "./notices.ts";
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
  type ChapterSize,
  type Creation,
  chapterSchema,
  chapterSizeSchema,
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
  type ReaderSettingsByScope,
  type ReaderSettingsChanges,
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

/** A picture of a catalog, that the server asks for: the other place does not know who looks at it. */
export const catalogPictureUrl = (catalogId: string, address: string) =>
  `/api/catalogs/${encodeURIComponent(catalogId)}/picture?url=${encodeURIComponent(address)}`;

/** First frame of an animation. */
export const stillUrl = (assetId: string) => `${assetUrl(assetId)}/still`;

/** The picture no wider than what it is shown at. */
export const sizedUrl = (assetId: string, width: (typeof imageWidths)[number]) =>
  `${assetUrl(assetId)}/size/${width}`;

/** Part of a very tall picture, counted from the top. Each one is `sliceHeight` tall. */
export const sliceUrl = (assetId: string, index: number) => `${assetUrl(assetId)}/slice/${index}`;

/** A copy of everything there is, as one file. */
export const backupUrl = (name: string) => `/api/admin/backups/${encodeURIComponent(name)}/file`;
/** What the server has written down, as text. */
export const eventsUrl = "/api/admin/events/file";

export type ApiClient = {
  /** Who is here, if anybody. */
  getSession(): Promise<SessionState>;
  /** The first account of all, that administers. */
  setUp(input: Setup): Promise<Account>;
  signIn(input: SignIn): Promise<Account>;
  signOut(): Promise<void>;
  getInvitation(token: string): Promise<InvitationGreeting>;
  acceptInvitation(token: string, input: Accept): Promise<Account>;
  getAccount(): Promise<AccountDetail>;
  rename(name: string): Promise<void>;
  changePassword(input: PasswordChange): Promise<void>;
  /** With everything that is theirs. Works belong to their library and stay. */
  deleteAccount(password: string): Promise<void>;
  closeSession(id: string): Promise<void>;
  /** All but the one that is asking. */
  closeOtherSessions(): Promise<void>;
  /** The ones that can be used. The first one has no name until somebody gives it one. */
  listLibraries(): Promise<Library[]>;
  moveWork(workId: string, libraryId: string): Promise<void>;
  admin: AdminClient;

  listWorks(): Promise<WorkSummary[]>;
  getWork(id: string): Promise<WorkDetail>;
  getChapter(id: string): Promise<Chapter>;
  /** Null lets the state follow the reading again. */
  setWorkState(workId: string, state: ManualState | null, change?: Change): Promise<void>;
  markChapters(workId: string, chapterIds: string[], finished: boolean, change?: Change): Promise<void>;
  /** Pictures, videos and audios of a work, in reading order. */
  getAlbum(workId: string): Promise<AlbumItem[]>;
  /** What each chapter takes, in order, before downloading it. */
  getSizes(workId: string): Promise<ChapterSize[]>;
  listLists(): Promise<List[]>;
  /** Creates it or replaces it. The id is chosen here. */
  saveList(id: string, input: ListInput): Promise<void>;
  /** Sets which works are in a list, in order. */
  setListWorks(id: string, workIds: string[]): Promise<void>;
  deleteList(id: string): Promise<void>;
  getPreferences(): Promise<Preferences>;
  /** Changes only the ones given. */
  savePreferences(changes: Preferences, change?: Change): Promise<Preferences>;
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
  saveReview(workId: string, review: Review, change?: Change): Promise<void>;
  /** Keeps what was read of a work as an earlier reading, and leaves it as not read. */
  startAgain(workId: string): Promise<{ id: string }>;
  /** Goes back to an earlier reading, and forgets the one after it. */
  restoreReading(id: string): Promise<void>;
  /** Whether this device receives notices, and the key of the server for asking the browser for them. */
  getNotices(): Promise<NoticeStatus>;
  receiveNotices(address: NoticeAddress): Promise<void>;
  stopNotices(): Promise<void>;
  /** Reads the linked folders again. */
  refreshLibrary(): Promise<{ changed: boolean }>;
  getReaderSettings(): Promise<ReaderSettingsByScope>;
  saveReaderSettings(
    scope: string,
    settings: ReaderSettingsChanges,
    change?: Change,
  ): Promise<ReaderSettingsByScope>;
  /** Highlights, notes and bookmarks of every work, in reading order. */
  listAnnotations(): Promise<Annotation[]>;
  /** Creates it or replaces it. The id is chosen here, so sending it twice does no harm. */
  saveAnnotation(id: string, input: AnnotationInput, options?: { keepalive?: boolean }): Promise<void>;
  deleteAnnotation(id: string, change?: Change): Promise<void>;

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
  /** Other places where there are works, for those who write. */
  listCatalogs(): Promise<Catalog[]>;
  /** One of its sections or what is found in it. `next` goes on from what came before. */
  getCatalogEntries(
    catalogId: string,
    place: { path?: string | undefined; text?: string | undefined; next?: string | null | undefined },
    signal?: AbortSignal,
  ): Promise<CatalogEntries>;
  getCatalogWork(catalogId: string, work: string): Promise<CatalogWork>;
  /** Starts an import with it. */
  bringWork(catalogId: string, input: BringInput): Promise<{ id: string }>;
  /** Where the new chapters of a work come from, if they come from somewhere. */
  getFollowing(workId: string): Promise<Following | null>;
  /** Looks now. Tells how many chapters are on their way. */
  checkFollowing(workId: string): Promise<{ chapters: number }>;
  stopFollowing(workId: string): Promise<void>;
  /** The programs that read the library of whoever asks. */
  listReadingApps(): Promise<ReadingApp[]>;
  addReadingApp(name: string): Promise<NewReadingApp>;
  removeReadingApp(id: string): Promise<void>;
  /** Folders of the server, to choose one. Without a path, where to begin. */
  browseFolders(path?: string): Promise<FolderList>;
  previewFolder(path: string): Promise<FolderPreview>;
  linkFolder(path: string, libraryId?: string): Promise<{ workIds: string[] }>;
  /** Folders that are read: the ones with a work in each of theirs, and the ones of a single work. */
  listWatchedFolders(): Promise<WatchedFolder[]>;
  /** Its works stay. */
  stopWatchingFolder(id: string): Promise<void>;
};

/** What only whoever administers can do. */
export type AdminClient = {
  getOverview(): Promise<AdminOverview>;
  listPeople(): Promise<Person[]>;
  setPermissions(personId: string, permissions: Permissions): Promise<void>;
  deletePerson(personId: string): Promise<void>;
  /** A link for choosing another password. */
  resetPassword(personId: string): Promise<Invitation>;
  listInvitations(): Promise<Invitation[]>;
  invite(permissions: Permissions): Promise<Invitation>;
  cancelInvitation(id: string): Promise<void>;
  listLibraries(): Promise<LibraryDetail[]>;
  createLibrary(name: string): Promise<{ id: string }>;
  renameLibrary(id: string, name: string): Promise<void>;
  setLibraryPeople(id: string, people: string[]): Promise<void>;
  deleteLibrary(id: string): Promise<void>;
  listTasks(): Promise<Task[]>;
  /** Does it now, and waits for it. */
  runTask(kind: TaskKind): Promise<void>;
  /** The last one first. */
  listEvents(): Promise<ServerEvent[]>;
  getSettings(): Promise<ServerSettings>;
  saveSettings(changes: Partial<ServerSettings>): Promise<ServerSettings>;
  /** The last one first. */
  listBackups(): Promise<Backup[]>;
  /** Everything goes back to that day. The server stops for a moment. */
  restoreBackup(name: string): Promise<void>;
  getNetwork(): Promise<Network>;
  /** Whether other devices of the house can come in. */
  openNetwork(open: boolean): Promise<Network>;
  listExtensions(): Promise<Extension[]>;
  /** What it asks for, before installing it. */
  previewExtension(source: ExtensionSource): Promise<ExtensionPreview>;
  /** Only the one that was seen, told by its `sha256`. */
  installExtension(source: ExtensionSource, sha256: string): Promise<{ id: string }>;
  changeExtension(id: string, changes: ExtensionChanges): Promise<void>;
  removeExtension(id: string): Promise<void>;
  listRepositories(): Promise<ExtensionRepository[]>;
  addRepository(url: string): Promise<{ id: string }>;
  refreshRepository(id: string): Promise<void>;
  /** What came from it stays. */
  removeRepository(id: string): Promise<void>;
};

/** When it was done, if it was not now. The last change wins, so it can be sent late, or twice. */
export type Change = { at?: string | undefined; keepalive?: boolean | undefined };

const created = z.object({ id: z.string() });
const rangeQuery = (range: ActivityRange = {}) => {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(range)) if (value !== undefined) query.set(name, value);
  return query.size > 0 ? `?${query}` : "";
};
const newWorkResult = created.extend({ chapterId: z.string() });

/** `onSignedOut` is told when the server does not know any more who is asking. */
export function createApiClient({
  fetcher = (...args) => fetch(...args),
  onSignedOut,
  language,
}: {
  fetcher?: typeof fetch;
  onSignedOut?: () => void;
  /** The one that the app speaks, which can be another than the one of the browser. */
  language?: () => string;
} = {}): ApiClient {
  const send = async (
    method: string,
    path: string,
    body?: unknown,
    keepalive = false,
    signal?: AbortSignal,
    change?: Change,
  ) => {
    let response: Response;
    try {
      response = await fetcher(`/api${path}`, {
        method,
        keepalive,
        ...(signal ? { signal } : {}),
        headers: {
          ...(body !== undefined && { "content-type": "application/json" }),
          ...(change?.at && { "x-changed-at": change.at }),
          ...(language && { "accept-language": language() }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ApiError("network");
    }
    if (response.ok) return response.status === 204 ? undefined : response.json();
    const parsed = errorSchema.safeParse(await response.json().catch(() => null));
    const code = parsed.success ? parsed.data.error : "server.unexpected";
    if (code === "account.required") onSignedOut?.();
    throw new ApiError(code);
  };
  const sendChange = (method: string, path: string, body: unknown, change?: Change) =>
    send(method, path, body, change?.keepalive, undefined, change);
  const id = encodeURIComponent;

  const admin: AdminClient = {
    listExtensions: async () => z.array(extensionSchema).parse(await send("GET", "/admin/extensions")),
    previewExtension: async (source) =>
      extensionPreviewSchema.parse(await send("POST", "/admin/extensions/preview", source)),
    installExtension: async (source, sha256) =>
      created.parse(await send("POST", "/admin/extensions", { source, sha256 })),
    changeExtension: async (extensionId, changes) => {
      await send("PATCH", `/admin/extensions/${id(extensionId)}`, changes);
    },
    removeExtension: async (extensionId) => {
      await send("DELETE", `/admin/extensions/${id(extensionId)}`);
    },
    listRepositories: async () => z.array(repositorySchema).parse(await send("GET", "/admin/repositories")),
    addRepository: async (url) => created.parse(await send("POST", "/admin/repositories", { url })),
    refreshRepository: async (repositoryId) => {
      await send("POST", `/admin/repositories/${id(repositoryId)}/refresh`);
    },
    removeRepository: async (repositoryId) => {
      await send("DELETE", `/admin/repositories/${id(repositoryId)}`);
    },
    getOverview: async () => adminOverviewSchema.parse(await send("GET", "/admin/overview")),
    listPeople: async () => z.array(personSchema).parse(await send("GET", "/admin/people")),
    setPermissions: async (personId, permissions) => {
      await send("PUT", `/admin/people/${id(personId)}`, permissions);
    },
    deletePerson: async (personId) => {
      await send("DELETE", `/admin/people/${id(personId)}`);
    },
    resetPassword: async (personId) =>
      invitationSchema.parse(await send("POST", `/admin/people/${id(personId)}/password`)),
    listInvitations: async () => z.array(invitationSchema).parse(await send("GET", "/admin/invitations")),
    invite: async (permissions) =>
      invitationSchema.parse(await send("POST", "/admin/invitations", permissions)),
    cancelInvitation: async (invitationId) => {
      await send("DELETE", `/admin/invitations/${id(invitationId)}`);
    },
    listLibraries: async () => z.array(libraryDetailSchema).parse(await send("GET", "/admin/libraries")),
    createLibrary: async (name) => created.parse(await send("POST", "/admin/libraries", { name })),
    renameLibrary: async (libraryId, name) => {
      await send("PATCH", `/admin/libraries/${id(libraryId)}`, { name });
    },
    setLibraryPeople: async (libraryId, people) => {
      await send("PUT", `/admin/libraries/${id(libraryId)}/people`, { people });
    },
    deleteLibrary: async (libraryId) => {
      await send("DELETE", `/admin/libraries/${id(libraryId)}`);
    },
    listTasks: async () => z.array(taskSchema).parse(await send("GET", "/admin/tasks")),
    runTask: async (kind) => {
      await send("POST", `/admin/tasks/${kind}`);
    },
    listEvents: async () => z.array(eventSchema).parse(await send("GET", "/admin/events")),
    getSettings: async () => serverSettingsSchema.parse(await send("GET", "/admin/settings")),
    saveSettings: async (changes) =>
      serverSettingsSchema.parse(await send("PATCH", "/admin/settings", changes)),
    listBackups: async () => z.array(backupSchema).parse(await send("GET", "/admin/backups")),
    restoreBackup: async (name) => {
      await send("POST", `/admin/backups/${id(name)}/restore`);
    },
    getNetwork: async () => networkSchema.parse(await send("GET", "/admin/network")),
    openNetwork: async (open) => networkSchema.parse(await send("PUT", "/admin/network", { open })),
  };

  return {
    admin,
    getSession: async () => sessionStateSchema.parse(await send("GET", "/session")),
    setUp: async (input) => accountSchema.parse(await send("POST", "/setup", input)),
    signIn: async (input) => accountSchema.parse(await send("POST", "/session", input)),
    signOut: async () => {
      await send("DELETE", "/session");
    },
    getInvitation: async (token) =>
      invitationGreetingSchema.parse(await send("GET", `/invitations/${id(token)}`)),
    acceptInvitation: async (token, input) =>
      accountSchema.parse(await send("POST", `/invitations/${id(token)}`, input)),
    getAccount: async () => accountDetailSchema.parse(await send("GET", "/me/account")),
    rename: async (name) => {
      await send("PATCH", "/me/account", { name });
    },
    changePassword: async (input) => {
      await send("PUT", "/me/password", input);
    },
    deleteAccount: async (password) => {
      await send("DELETE", "/me/account", { password });
    },
    closeSession: async (sessionId) => {
      await send("DELETE", `/me/sessions/${id(sessionId)}`);
    },
    closeOtherSessions: async () => {
      await send("DELETE", "/me/sessions");
    },
    listLibraries: async () => z.array(librarySchema).parse(await send("GET", "/libraries")),
    moveWork: async (workId, libraryId) => {
      await send("PUT", `/works/${id(workId)}/library`, { libraryId });
    },
    listWorks: async () => z.array(workSummarySchema).parse(await send("GET", "/works")),
    getWork: async (workId) => workDetailSchema.parse(await send("GET", `/works/${id(workId)}`)),
    getChapter: async (chapterId) => chapterSchema.parse(await send("GET", `/chapters/${id(chapterId)}`)),
    setWorkState: async (workId, state, change) => {
      await sendChange("PUT", `/works/${id(workId)}/state`, { state }, change);
    },
    markChapters: async (workId, chapterIds, finished, change) => {
      await sendChange("PUT", `/works/${id(workId)}/chapters/read`, { chapterIds, finished }, change);
    },
    getAlbum: async (workId) =>
      z.array(albumItemSchema).parse(await send("GET", `/works/${id(workId)}/media`)),
    getSizes: async (workId) =>
      z.array(chapterSizeSchema).parse(await send("GET", `/works/${id(workId)}/sizes`)),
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
    savePreferences: async (changes, change) =>
      preferencesSchema.parse(await sendChange("PATCH", "/me/preferences", changes, change)),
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
    saveReview: async (workId, review, change) => {
      await sendChange("PUT", `/works/${id(workId)}/review`, review, change);
    },
    getNotices: async () => noticeStatusSchema.parse(await send("GET", "/me/notices")),
    receiveNotices: async (address) => {
      await send("PUT", "/me/notices", address);
    },
    stopNotices: async () => {
      await send("DELETE", "/me/notices");
    },
    startAgain: async (workId) => created.parse(await send("POST", `/works/${id(workId)}/readings`)),
    restoreReading: async (readingId) => {
      await send("POST", `/me/readings/${id(readingId)}/restore`);
    },
    refreshLibrary: async () => refreshResultSchema.parse(await send("POST", "/library/refresh")),
    getReaderSettings: async () =>
      readerSettingsByScopeSchema.parse(await send("GET", "/me/reader-settings")),
    saveReaderSettings: async (scope, settings, change) =>
      readerSettingsByScopeSchema.parse(
        await sendChange("PATCH", `/me/reader-settings/${id(scope)}`, settings, change),
      ),
    listAnnotations: async () => z.array(annotationSchema).parse(await send("GET", "/annotations")),
    saveAnnotation: async (annotationId, input, options) => {
      await send("PUT", `/annotations/${id(annotationId)}`, input, options?.keepalive);
    },
    deleteAnnotation: async (annotationId, change) => {
      await sendChange("DELETE", `/annotations/${id(annotationId)}`, undefined, change);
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
    listCatalogs: async () => z.array(catalogSchema).parse(await send("GET", "/catalogs")),
    getCatalogEntries: async (catalogId, place, signal) => {
      const query = new URLSearchParams();
      for (const [name, value] of Object.entries(place)) if (value) query.set(name, value);
      const path = `/catalogs/${id(catalogId)}/entries?${query}`;
      return catalogEntriesSchema.parse(await send("GET", path, undefined, false, signal));
    },
    getCatalogWork: async (catalogId, work) =>
      catalogWorkSchema.parse(await send("GET", `/catalogs/${id(catalogId)}/work?work=${id(work)}`)),
    bringWork: async (catalogId, input) =>
      created.parse(await send("POST", `/catalogs/${id(catalogId)}/works`, input)),
    getFollowing: async (workId) =>
      followingSchema.nullable().parse(await send("GET", `/works/${id(workId)}/following`)),
    checkFollowing: async (workId) =>
      z.object({ chapters: z.number() }).parse(await send("POST", `/works/${id(workId)}/following/check`)),
    stopFollowing: async (workId) => {
      await send("DELETE", `/works/${id(workId)}/following`);
    },
    listReadingApps: async () => z.array(readingAppSchema).parse(await send("GET", "/me/reading-apps")),
    addReadingApp: async (name) =>
      newReadingAppSchema.parse(await send("POST", "/me/reading-apps", { name })),
    removeReadingApp: async (appId) => {
      await send("DELETE", `/me/reading-apps/${id(appId)}`);
    },
    browseFolders: async (path) =>
      folderListSchema.parse(await send("GET", `/folders/browse${path ? `?path=${id(path)}` : ""}`)),
    previewFolder: async (path) =>
      folderPreviewSchema.parse(await send("POST", "/folders/preview", { path })),
    linkFolder: async (path, libraryId) =>
      z
        .object({ workIds: z.array(z.string()) })
        .parse(await send("POST", "/folders/link", { path, libraryId })),
    listWatchedFolders: async () => z.array(watchedFolderSchema).parse(await send("GET", "/folders")),
    stopWatchingFolder: async (folderId) => {
      await send("DELETE", `/folders/${id(folderId)}`);
    },
  };
}
