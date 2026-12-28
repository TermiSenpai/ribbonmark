import { ApiError, createApiClient } from "@app/api-contract";
import { QueryClient, queryOptions } from "@tanstack/react-query";
import { useEffect } from "react";
import { NoteStore } from "./reading/notes.ts";
import { PositionStore } from "./reading/positions.ts";

export const api = createApiClient();
export const positions = new PositionStore(localStorage, api.savePosition);
export const noteStore = new NoteStore(localStorage, api);

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: (count, error) => count < 2 && error instanceof ApiError && error.code === "network",
    },
  },
});

export const queries = {
  works: queryOptions({ queryKey: ["works"], queryFn: api.listWorks }),
  work: (id: string) => queryOptions({ queryKey: ["works", id], queryFn: () => api.getWork(id) }),
  chapter: (id: string) => queryOptions({ queryKey: ["chapters", id], queryFn: () => api.getChapter(id) }),
  annotations: queryOptions({ queryKey: ["annotations"], queryFn: api.listAnnotations }),
  readerSettings: queryOptions({
    queryKey: ["reader-settings"],
    queryFn: api.getReaderSettings,
    staleTime: Infinity,
  }),
};

/** How often the folders are checked while the app is in view. It only looks at dates and sizes. */
const REFRESH_MS = 15_000;

/** Brings in what was written in the linked folders, and sends what was read without connection. */
export function useLibraryRefresh() {
  useEffect(() => {
    let stopped = false;
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        await Promise.all([positions.sendPending(), noteStore.sendPending()]);
        const { changed } = await api.refreshLibrary();
        if (changed && !stopped)
          await queryClient.invalidateQueries({
            predicate: ({ queryKey }) => queryKey[0] !== "reader-settings",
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
