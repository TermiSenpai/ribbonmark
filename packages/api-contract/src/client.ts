import { z } from "zod";
import {
  type Annotation,
  type AnnotationInput,
  annotationSchema,
  type Chapter,
  chapterSchema,
  type ErrorCode,
  errorSchema,
  type PositionInput,
  type ReaderSettings,
  type ReaderSettingsByScope,
  readerSettingsByScopeSchema,
  refreshResultSchema,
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

export type ApiClient = {
  listWorks(): Promise<WorkSummary[]>;
  getWork(id: string): Promise<WorkDetail>;
  getChapter(id: string): Promise<Chapter>;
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
  const send = async (method: string, path: string, body?: unknown, keepalive = false) => {
    let response: Response;
    try {
      response = await fetcher(`/api${path}`, {
        method,
        keepalive,
        ...(body === undefined
          ? {}
          : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      });
    } catch {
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
