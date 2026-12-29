import { ApiError } from "@app/api-contract";
import type { Upload } from "@app/editor";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api, personalStorage } from "../api.ts";
import { newId } from "../reading/notes.ts";
import { DraftKeeper } from "./draft-keeper.ts";
import { SessionRegistry, WritingSession } from "./session.ts";
import { uploadTo } from "./upload.ts";

const registry = new SessionRegistry();
export const forgetSession = (session: WritingSession) => registry.forget(session);

/** Chapters closed a moment ago may still have something to send. */
export const flushSessions = () =>
  Promise.all(registry.sessions.map((session) => session.keeper.flush())).then(() => undefined);

export type SessionSetup = {
  placeholders: { empty: string; line: string };
  onUploadError: (file: File, error: unknown) => void;
};

/** Opens a chapter to write in it. While the next one arrives, the previous one stays. */
export function useWritingSession(chapterId: string, setup: SessionSetup) {
  const [session, setSession] = useState<WritingSession | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(setup);
  latest.current = setup;

  // biome-ignore lint/correctness/useExhaustiveDependencies: every attempt opens it again.
  useEffect(() => {
    let isGone = false;
    let opened: WritingSession | null = null;
    const create = async () => {
      const draft = await api.getDraft(chapterId);
      const upload: Upload = uploadTo(draft.workId);
      return new WritingSession(new DraftKeeper(personalStorage, api, draft), draft, {
        createId: newId,
        placeholders: latest.current.placeholders,
        upload,
        onUploadError: (file, problem) => latest.current.onUploadError(file, problem),
      });
    };
    setError(null);
    registry.open(chapterId, create).then(
      (next) => {
        if (isGone) return registry.close(next);
        opened = next;
        setSession(next);
      },
      (problem) => {
        if (!isGone) setError(problem ?? new ApiError("server.unexpected"));
      },
    );
    return () => {
      isGone = true;
      if (opened) registry.close(opened);
    };
  }, [chapterId, attempt]);

  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === "hidden") for (const open of registry.sessions) open.keeper.hide();
    };
    const leave = () => {
      for (const open of registry.sessions) open.keeper.hide();
    };
    const warn = (event: BeforeUnloadEvent) => {
      if (registry.sessions.some((open) => open.uploading > 0)) event.preventDefault();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", leave);
    window.addEventListener("beforeunload", warn);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("beforeunload", warn);
    };
  }, []);

  return { session, error, retry: () => setAttempt((count) => count + 1) };
}

export const useDraftStatus = ({ keeper }: WritingSession) =>
  useSyncExternalStore(keeper.subscribe, keeper.getStatus);
export const useTitle = (session: WritingSession) =>
  useSyncExternalStore(session.subscribe, session.getTitle);
