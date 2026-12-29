import { useEffect, useState, useSyncExternalStore } from "react";
import { connection, downloads } from "../api.ts";
import type { Download } from "./downloads.ts";
import { newVersion } from "./worker.ts";

export const useOnline = () => useSyncExternalStore(connection.subscribe, () => connection.isOnline);

/** Works kept on this device. */
export const useDownloads = () => useSyncExternalStore(downloads.subscribe, () => downloads.list);
export const useDownload = (workId: string): Download | undefined =>
  useSyncExternalStore(downloads.subscribe, () => downloads.of(workId));

export const useNewVersion = () => useSyncExternalStore(newVersion.subscribe, () => newVersion.isReady);

/** A stumble of the network is not worth moving the page for. */
const STUMBLE_MS = 1500;

export function useIsAway() {
  const isOnline = useOnline();
  const [isAway, setAway] = useState(false);
  useEffect(() => {
    if (isOnline) return setAway(false);
    const timer = window.setTimeout(() => setAway(true), STUMBLE_MS);
    return () => window.clearTimeout(timer);
  }, [isOnline]);
  return isAway;
}
