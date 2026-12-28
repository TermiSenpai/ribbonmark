import { z } from "zod";
import {
  type AlbumItem,
  type Annotation,
  type AnnotationInput,
  albumItemSchema,
  annotationSchema,
  type Chapter,
  chapterSchema,
  type ErrorCode,
  errorSchema,
  type imageWidths,
  type List,
  type ListInput,
  listSchema,
  type ManualState,
  type PositionInput,
  type Preferences,
  preferencesSchema,
  type ReaderSettings,
  type ReaderSettingsByScope,
  readerSettingsByScopeSchema,
  refreshResultSchema,
  type SearchResult,
  searchResultSchema,
  type WorkDetail,
  type WorkSummary,
  workDetailSchema,
  workSummarySchema,
} from "./schemas.ts";

export class ApiError extends Error {
  readonly code: ErrorCode | "network";
  constructor(code: ErrorCode | "network") {
    super(code);
    this.name = "ApiError";
    this.code = code;
  }
}

export const assetUrl = (assetId: string) => `/api/assets/${encodeURIComponent(assetId)}`;

/** First frame of an animation. */
export const stillUrl = (assetId: string) => `${assetUrl(assetId)}/still`;

/** The picture no wider than what it is shown at. */
export const sizedUrl = (assetId: string, width: (typeof imageWidths)[number]) =>
  `${assetUrl(assetId)}/size/${width}`;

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
  /** Titles of chapters and text. Works and notes are already here, so they are searched here. */
  search(query: string, options: { withinRead: boolean; signal?: AbortSignal }): Promise<SearchResult>;
  /** `keepalive` lets the request finish while the page is closing. */
  savePosition(chapterId: string, input: PositionInput, options?: { keepalive?: boolean }): Promise<void>;
  /** Reads the linked folders again. */
  refreshLibrary(): Promise<{ changed: boolean }>;
  getReaderSettings(): Promise<ReaderSettingsByScope>;
  saveReaderSettings(scope: string, settings: ReaderSettings): Promise<ReaderSettingsByScope>;
  /** Highlights, notes and bookmarks of every work, in reading order. */
  listAnnotations(): Promise<Annotation[]>;
  /** Creates it or replaces it. The id is chosen here, so sending it twice does no harm. */
  saveAnnotation(id: string, input: AnnotationInput, options?: { keepalive?: boolean }): Promise<void>;
  deleteAnnotation(id: string): Promise<void>;
};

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
    search: async (query, { withinRead, signal }) =>
      searchResultSchema.parse(
        await send("GET", `/search?q=${id(query)}&read=${withinRead}`, undefined, false, signal),
      ),
    savePosition: async (chapterId, input, options) => {
      await send("PUT", `/chapters/${id(chapterId)}/position`, input, options?.keepalive);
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
  };
}
