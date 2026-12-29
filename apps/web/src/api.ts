// Also here, and first: every page shares the file where this ends up, with all the schemas.
import "@app/api-contract/browser";
import {
  type Account,
  type ActivityRange,
  ApiError,
  accountSchema,
  createApiClient,
  type ImportSummary,
  type Preferences,
  type SessionState,
} from "@app/api-contract";
import { enter, leave, personCache } from "@app/offline";
import {
  infiniteQueryOptions,
  keepPreviousData,
  QueryClient,
  queryOptions,
  useQuery,
} from "@tanstack/react-query";
import { useEffect } from "react";
import { expiry } from "./account/expiry.ts";
import { PersonalStorage } from "./account/personal-storage.ts";
import { setReadingSpeed } from "./connectors/speed.ts";
import { i18n } from "./i18n.ts";
import { offlineFetch } from "./offline/answers.ts";
import { ChangeStore } from "./offline/changes.ts";
import { Clock } from "./offline/clock.ts";
import { Connection } from "./offline/connection.ts";
import { type DownloadPlan, Downloads } from "./offline/downloads.ts";
import { finishedSince } from "./offline/finished.ts";
import { forgetNotices, renewNotices, showNotice } from "./offline/notices.ts";
import { keepForGood } from "./offline/space.ts";
import { chapterWith, summaryOf, type Waiting, workWith } from "./offline/waiting.ts";
import { NoteStore } from "./reading/notes.ts";
import { PositionStore } from "./reading/positions.ts";
import { SessionStore } from "./reading/sessions.ts";

const ACCOUNT_KEY = "account";
/** What whoever is here leaves on the device. */
export const personalStorage = new PersonalStorage(localStorage);
let hasCome = false;

const AWAY_KEY = "away";
/** For this window only: the next page of the app does not wait again to find it out. */
export const connection = new Connection(sessionStorage.getItem(AWAY_KEY) === null);
connection.subscribe(() => {
  if (connection.isOnline) sessionStorage.removeItem(AWAY_KEY);
  else sessionStorage.setItem(AWAY_KEY, "1");
});
/** Whoever is here, or was the last time while the server has not said it. */
let personId = lastAccount()?.id ?? null;
/** Only secure pages have them: without them the app needs the connection. */
export const deviceCaches: CacheStorage | undefined = globalThis.caches;
export const currentPersonId = () => personId;

const clock = new Clock(localStorage);
/** The time of the server: what is done on several devices is put in order by it. */
export const now = clock.now;

export const api = createApiClient({
  fetcher: offlineFetch({
    fetcher: (...args) => fetch(...args),
    caches: deviceCaches,
    connection,
    clock,
    person: currentPersonId,
  }),
  onSignedOut: () => expiry.set(hasCome),
  language: () => i18n.language,
});
export const positions = new PositionStore(personalStorage, api.savePosition);
export const sessions = new SessionStore(personalStorage, api.saveSession);
export const noteStore = new NoteStore(personalStorage, api, now);
/** Everything else that somebody chooses: it reaches the server now, or when it can be reached. */
export const changes = new ChangeStore(personalStorage, api, now);

export const downloads = new Downloads({
  caches: deviceCaches,
  fetcher: (...args) => fetch(...args),
  person: currentPersonId,
  locks: globalThis.navigator?.locks,
});

/** What was read, noted and chosen without connection. */
export const sendPending = () =>
  Promise.all([
    positions.sendPending(),
    sessions.sendPending(),
    noteStore.sendPending(),
    changes.sendPending(),
  ]);

export const queryClient = new QueryClient({
  defaultOptions: {
    // The browser does not know whether the server can be reached, or what is kept on the device.
    mutations: { networkMode: "always" },
    queries: {
      networkMode: "always",
      refetchOnWindowFocus: false,
      // Once it is known that the server is not there, waiting for it only delays saying so.
      retry: (count, error) =>
        count < (connection.isOnline ? 2 : 1) && error instanceof ApiError && error.code === "network",
      retryDelay: (count) => 300 * 3 ** count,
    },
  },
});

/** How often something that the server is doing is looked at. */
export const WORKING_MS = 600;
export const isWorking = (item: Pick<ImportSummary, "state"> | undefined) =>
  item?.state === "fetching" || item?.state === "reading" || item?.state === "saving";

/** What another place says holds for a while. */
const CATALOG_MS = 5 * 60_000;

export const queries = {
  session: queryOptions({
    queryKey: ["session"],
    queryFn: getSession,
    staleTime: Infinity,
    gcTime: Infinity,
  }),
  account: queryOptions({ queryKey: ["account"], queryFn: api.getAccount }),
  invitation: (token: string) =>
    queryOptions({
      queryKey: ["invitation", token],
      queryFn: () => api.getInvitation(token),
      staleTime: Infinity,
    }),
  libraries: queryOptions({ queryKey: ["libraries"], queryFn: api.listLibraries, staleTime: 60_000 }),
  works: queryOptions({ queryKey: ["works"], queryFn: () => withSpeed(getWorks()) }),
  work: (id: string) => queryOptions({ queryKey: ["works", id], queryFn: () => withSpeed(getWork(id)) }),
  sizes: (id: string) =>
    queryOptions({ queryKey: ["works", id, "sizes"], queryFn: () => api.getSizes(id), gcTime: 60_000 }),
  activity: queryOptions({ queryKey: ["activity"], queryFn: getActivity }),
  sessions: (range: ActivityRange) =>
    queryOptions({
      queryKey: ["activity", "sessions", range],
      queryFn: () => api.listSessions(range),
      placeholderData: keepPreviousData,
    }),
  chapter: (id: string) => queryOptions({ queryKey: ["chapters", id], queryFn: () => getChapter(id) }),
  annotations: queryOptions({ queryKey: ["annotations"], queryFn: api.listAnnotations }),
  album: (id: string) => queryOptions({ queryKey: ["works", id, "album"], queryFn: () => api.getAlbum(id) }),
  lists: queryOptions({ queryKey: ["lists"], queryFn: api.listLists }),
  preferences: queryOptions({ queryKey: ["preferences"], queryFn: getPreferences, staleTime: Infinity }),
  search: (query: string, withinRead: boolean) =>
    queryOptions({
      queryKey: ["search", query, withinRead],
      queryFn: ({ signal }) => api.search(query, { withinRead, signal }),
      enabled: query !== "",
      placeholderData: keepPreviousData,
      gcTime: 60_000,
    }),
  creations: queryOptions({ queryKey: ["creations"], queryFn: api.listCreations }),
  /** A work as its author sees it. */
  manuscript: (id: string) =>
    queryOptions({ queryKey: ["manuscripts", id], queryFn: () => api.getManuscript(id) }),
  history: (chapterId: string) =>
    queryOptions({
      queryKey: ["history", chapterId],
      queryFn: () => api.getHistory(chapterId),
      staleTime: 0,
      gcTime: 0,
    }),
  historyText: (chapterId: string, entryId: string) =>
    queryOptions({
      queryKey: ["history", chapterId, entryId],
      queryFn: () => api.getHistoryText(chapterId, entryId),
      staleTime: Infinity,
    }),
  trash: queryOptions({ queryKey: ["trash"], queryFn: api.listTrash }),
  folders: (path: string | undefined) =>
    queryOptions({ queryKey: ["folders", path ?? ""], queryFn: () => api.browseFolders(path) }),
  folderPreview: (path: string) =>
    queryOptions({ queryKey: ["folder-preview", path], queryFn: () => api.previewFolder(path), gcTime: 0 }),
  watchedFolders: queryOptions({ queryKey: ["watched-folders"], queryFn: api.listWatchedFolders }),
  imports: queryOptions({
    queryKey: ["imports"],
    queryFn: api.listImports,
    refetchInterval: ({ state }) => (state.data?.some(isWorking) ? WORKING_MS : false),
  }),
  import: (id: string) =>
    queryOptions({
      queryKey: ["imports", id],
      queryFn: () => api.getImport(id),
      refetchInterval: ({ state }) => (isWorking(state.data) ? WORKING_MS : false),
    }),
  catalogs: queryOptions({ queryKey: ["catalogs"], queryFn: api.listCatalogs }),
  /** One section of a catalog, or what is found in it. The other place is not asked again for a while. */
  catalogEntries: (id: string, place: { path?: string | undefined; text?: string | undefined }) =>
    infiniteQueryOptions({
      queryKey: ["catalogs", id, "entries", place],
      queryFn: ({ pageParam, signal }) => api.getCatalogEntries(id, { ...place, next: pageParam }, signal),
      initialPageParam: null as string | null,
      getNextPageParam: ({ next }) => next,
      staleTime: CATALOG_MS,
    }),
  catalogWork: (id: string, work: string) =>
    queryOptions({
      queryKey: ["catalogs", id, "work", work],
      queryFn: () => api.getCatalogWork(id, work),
      staleTime: CATALOG_MS,
    }),
  following: (workId: string) =>
    queryOptions({ queryKey: ["following", workId], queryFn: () => api.getFollowing(workId) }),
  readingApps: queryOptions({ queryKey: ["reading-apps"], queryFn: api.listReadingApps }),
  /** Text of a chapter that is being reviewed. It is another one if its file is divided again. */
  importText: (id: string, unit: number, chapter: number, source: string) =>
    queryOptions({
      queryKey: ["import-text", id, unit, chapter, source],
      queryFn: () => api.getImportText(id, unit, chapter),
      staleTime: Infinity,
      gcTime: 60_000,
    }),
  readerSettings: queryOptions({
    queryKey: ["reader-settings"],
    queryFn: async () => changes.readerSettings(await api.getReaderSettings()),
    staleTime: Infinity,
  }),
};

export async function forgetAccount() {
  localStorage.removeItem(ACCOUNT_KEY);
  personId = null;
  void forgetNotices().catch(() => {});
  if (deviceCaches) await leave(deviceCaches).catch(() => {});
}

/** Leaves nothing of whoever is here on the device, for when the account is deleted. */
export async function forgetEverything() {
  personalStorage.clear();
  if (personId !== null) await deviceCaches?.delete(personCache(personId)).catch(() => false);
  await forgetAccount();
}

/** Whoever came in the last time, for opening the app without connection. */
function lastAccount(): Account | null {
  try {
    const account = accountSchema.safeParse(JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? "null"));
    return account.success ? account.data : null;
  } catch {
    return null;
  }
}

async function getSession(): Promise<SessionState> {
  let session: SessionState;
  try {
    session = await api.getSession();
  } catch (error) {
    const account = lastAccount();
    if (!account) throw error;
    session = { state: "signedIn", account };
  }
  if (session.state !== "signedIn") {
    await forgetAccount();
    return session;
  }
  hasCome = true;
  personId = session.account.id;
  personalStorage.open(personId);
  if (deviceCaches) await enter(deviceCaches, personId).catch(() => {});
  try {
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify(session.account));
  } catch {
    // Without room for it, the app needs the connection to be opened.
  }
  return session;
}

// What the server says, with what was done here and it does not know yet.

/** The work of a place that was saved before it said it. */
const workOfPlace = (chapterId: string) =>
  downloads.list.find(({ chapterIds }) => chapterIds.has(chapterId))?.workId;

function waitingFor(workId: string): Waiting {
  const places = positions
    .waiting()
    .filter(({ workId: own, position }) => (own ?? workOfPlace(position.locator.chapterId)) === workId)
    .map(({ position }) => position);
  const marks = changes.marks(workId);
  return { places, marks, state: changes.state(workId), review: changes.review(workId) };
}

const getWork = async (id: string) => workWith(await api.getWork(id), waitingFor(id));

async function getWorks() {
  const works = await api.listWorks();
  const waiting = new Set([
    ...changes.works(),
    ...positions.waiting().map(({ workId, position }) => workId ?? workOfPlace(position.locator.chapterId)),
  ]);
  if (waiting.size === 0) return works;
  return Promise.all(
    works.map(async (work) => {
      if (!waiting.has(work.id)) return work;
      // Its chapters are needed. Without them it stays as the server said.
      return getWork(work.id).then(summaryOf, () => work);
    }),
  );
}

async function getChapter(id: string) {
  const chapter = await api.getChapter(id);
  return chapterWith(chapter, changes.marks(chapter.workId)[id]);
}

async function getPreferences(): Promise<Preferences> {
  return { ...(await api.getPreferences()), ...changes.preferences() };
}

async function getActivity() {
  const activity = await api.getActivity();
  setReadingSpeed(activity.speed);
  return activity;
}

const SPEED_LASTS_MS = 10 * 60_000;

/** The time that a work takes depends on who reads it, so it has to be known before showing the work. */
async function withSpeed<T>(works: Promise<T>): Promise<T> {
  const speed = queryClient
    .ensureQueryData({ ...queries.activity, revalidateIfStale: true, staleTime: SPEED_LASTS_MS })
    .catch(() => undefined);
  const [result] = await Promise.all([works, speed]);
  return result;
}

/** Choices of the reader that are the same on every device. */
export function usePreferences() {
  const { data, isPending } = useQuery(queries.preferences);
  return { preferences: data ?? {}, isLoaded: !isPending, change: changePreferences };
}

export async function changePreferences(chosen: Preferences) {
  const { queryKey } = queries.preferences;
  const before = queryClient.getQueryData(queryKey);
  queryClient.setQueryData(queryKey, { ...before, ...chosen });
  try {
    await changes.savePreferences(chosen);
  } catch {
    // The server does not take it. It still holds until the page is closed.
  }
}

/** What the server says in the language of the app: the names of the extensions. */
i18n.on("languageChanged", () => {
  const spoken = ["admin", "catalogs", "following"];
  void queryClient.invalidateQueries({ predicate: ({ queryKey }) => spoken.includes(String(queryKey[0])) });
});

export const refreshActivity = () => queryClient.invalidateQueries({ queryKey: queries.activity.queryKey });
/** Everything that says what has been read. */
export const refreshWorks = () => queryClient.invalidateQueries({ queryKey: queries.works.queryKey });
export const refreshImports = () => queryClient.invalidateQueries({ queryKey: queries.imports.queryKey });
export const refreshLists = () => queryClient.invalidateQueries({ queryKey: queries.lists.queryKey });

/** Everything that changes when a work is written, published, thrown away or brought back. */
export const refreshCreations = () =>
  queryClient.invalidateQueries({
    predicate: ({ queryKey }) =>
      ["works", "creations", "manuscripts", "chapters", "trash", "annotations", "lists"].includes(
        String(queryKey[0]),
      ),
  });

/** How often the folders are checked while the app is in view. It only looks at dates and sizes. */
const REFRESH_MS = 15_000;

/** What does not change when a folder does. */
const OWN_PACE = [
  "session",
  "account",
  "libraries",
  "admin",
  "reader-settings",
  "preferences",
  "lists",
  "history",
  "folders",
  "imports",
  "catalogs",
  "following",
  "reading-apps",
];

const CHECK_MS = 5000;

/** Asks the server for the least, to know whether it is there. */
async function lookForServer() {
  const response = await fetch("/api/health", { signal: AbortSignal.timeout(CHECK_MS) });
  if (!response.ok) throw new ApiError("network");
  await sendPending();
  connection.set(true);
  // What is on screen may be what was kept.
  await queryClient.invalidateQueries();
}

/** Goes on with what was left half done, and with what the browser may have deleted by itself. */
async function openDownloads() {
  await downloads.load();
  await downloads.check();
  if (!connection.isOnline) return;
  if (downloads.list.length > 0) bringReaderNeeds();
  await downloads.refresh();
}

/** For whoever left the app doing it in the background. */
function tellDownloads() {
  let before = downloads.list;
  return downloads.subscribe(() => {
    const finished = finishedSince(before, downloads.list);
    before = downloads.list;
    if (queryClient.getQueryData(queries.preferences.queryKey)?.noticesDownloads === false) return;
    for (const { workId, title } of finished)
      void showNotice({ type: "download", workId, title }).catch(() => {});
  });
}

/** What the reader opens with is kept once it has been asked for, and it may not have been opened yet. */
const bringReaderNeeds = () =>
  void Promise.allSettled([
    queryClient.ensureQueryData(queries.readerSettings),
    queryClient.ensureQueryData(queries.annotations),
  ]);

/** Keeps a work on this device. It goes on by itself, whatever is done in the app. */
export function download(work: { id: string; title: string }, plan: DownloadPlan) {
  void keepForGood();
  bringReaderNeeds();
  void downloads.add(work, plan);
}

/** Brings in what was written in the linked folders, and sends what was read without connection. */
export function useLibraryRefresh() {
  useEffect(() => {
    let stopped = false;
    let isBusy = false;
    const refresh = async () => {
      if (document.visibilityState !== "visible" || isBusy) return;
      isBusy = true;
      try {
        const wasAway = !connection.isOnline;
        if (wasAway) await lookForServer();
        else await sendPending();
        const { changed } = await api.refreshLibrary();
        if (wasAway || changed) void downloads.refresh();
        if (changed && !stopped)
          await queryClient.invalidateQueries({
            predicate: ({ queryKey }) => !OWN_PACE.includes(String(queryKey[0])),
          });
      } catch {
        // The next turn tries again. What is on screen can still be read.
      } finally {
        isBusy = false;
      }
    };
    void refresh();
    void openDownloads();
    void renewNotices(api).catch(() => {});
    const stopTelling = tellDownloads();
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      stopped = true;
      stopTelling();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, []);
}
