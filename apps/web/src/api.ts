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
import { keepPreviousData, QueryClient, queryOptions, useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { expiry } from "./account/expiry.ts";
import { PersonalStorage } from "./account/personal-storage.ts";
import { setReadingSpeed } from "./connectors/speed.ts";
import { NoteStore } from "./reading/notes.ts";
import { PositionStore } from "./reading/positions.ts";
import { SessionStore } from "./reading/sessions.ts";

/** What whoever is here leaves on the device. */
export const personalStorage = new PersonalStorage(localStorage);
let hasCome = false;

export const api = createApiClient({ onSignedOut: () => expiry.set(hasCome) });
export const positions = new PositionStore(personalStorage, api.savePosition);
export const sessions = new SessionStore(personalStorage, api.saveSession);
export const noteStore = new NoteStore(personalStorage, api);

/** What was read and noted without connection. */
export const sendPending = () =>
  Promise.all([positions.sendPending(), sessions.sendPending(), noteStore.sendPending()]);

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: (count, error) => count < 2 && error instanceof ApiError && error.code === "network",
    },
  },
});

/** How often something that the server is doing is looked at. */
export const WORKING_MS = 600;
export const isWorking = (item: Pick<ImportSummary, "state"> | undefined) =>
  item?.state === "reading" || item?.state === "saving";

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
  works: queryOptions({ queryKey: ["works"], queryFn: () => withSpeed(api.listWorks()) }),
  work: (id: string) => queryOptions({ queryKey: ["works", id], queryFn: () => withSpeed(api.getWork(id)) }),
  activity: queryOptions({ queryKey: ["activity"], queryFn: getActivity }),
  sessions: (range: ActivityRange) =>
    queryOptions({
      queryKey: ["activity", "sessions", range],
      queryFn: () => api.listSessions(range),
      placeholderData: keepPreviousData,
    }),
  chapter: (id: string) => queryOptions({ queryKey: ["chapters", id], queryFn: () => api.getChapter(id) }),
  annotations: queryOptions({ queryKey: ["annotations"], queryFn: api.listAnnotations }),
  album: (id: string) => queryOptions({ queryKey: ["works", id, "album"], queryFn: () => api.getAlbum(id) }),
  lists: queryOptions({ queryKey: ["lists"], queryFn: api.listLists }),
  preferences: queryOptions({ queryKey: ["preferences"], queryFn: api.getPreferences, staleTime: Infinity }),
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
    queryFn: api.getReaderSettings,
    staleTime: Infinity,
  }),
};

const ACCOUNT_KEY = "account";
export const forgetAccount = () => localStorage.removeItem(ACCOUNT_KEY);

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
    forgetAccount();
    return session;
  }
  hasCome = true;
  personalStorage.open(session.account.id);
  try {
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify(session.account));
  } catch {
    // Without room for it, the app needs the connection to be opened.
  }
  return session;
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

export async function changePreferences(changes: Preferences) {
  const { queryKey } = queries.preferences;
  const before = queryClient.getQueryData(queryKey);
  queryClient.setQueryData(queryKey, { ...before, ...changes });
  try {
    await api.savePreferences(changes);
  } catch {
    // It still holds until the page is closed.
  }
}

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
];

/** Brings in what was written in the linked folders, and sends what was read without connection. */
export function useLibraryRefresh() {
  useEffect(() => {
    let stopped = false;
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        await sendPending();
        const { changed } = await api.refreshLibrary();
        if (changed && !stopped)
          await queryClient.invalidateQueries({
            predicate: ({ queryKey }) => !OWN_PACE.includes(String(queryKey[0])),
          });
      } catch {
        // The next turn tries again. What is on screen can still be read.
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
}
