import { type ReaderSettings, readerSettingsSchema } from "@app/api-contract";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, queries, queryClient } from "../api.ts";
import {
  type AllSettings,
  applyChange,
  effectiveSettings,
  type ScopeName,
  type SettingsByScope,
  scopesOf,
} from "./settings.ts";

const DEVICE_KEY = "reader-size";
const SAVE_DELAY_MS = 400;
export const SIZE = { min: 14, max: 32 };

function readSizes(): SettingsByScope {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(DEVICE_KEY) ?? "{}");
    if (typeof stored !== "object" || stored === null) return {};
    return Object.fromEntries(
      Object.entries(stored)
        .filter(([, size]) => typeof size === "number" && size >= SIZE.min && size <= SIZE.max)
        .map(([scope, size]) => [scope, { size }]),
    );
  } catch {
    return {};
  }
}

function writeSizes(saved: SettingsByScope) {
  const sizes = Object.entries(saved).flatMap(([scope, { size }]) =>
    size === undefined ? [] : [[scope, size]],
  );
  try {
    localStorage.setItem(DEVICE_KEY, JSON.stringify(Object.fromEntries(sizes)));
  } catch {
    // The size lasts until the page is closed.
  }
}

/** Settings for a work: the shared ones come from the server, the size of the letters from this device. */
export function useReaderSettings(work: { id: string; kind: string }) {
  const { data: shared, isPending } = useQuery(queries.readerSettings);
  const [sizes, setSizes] = useState(readSizes);
  const pending = useRef(new Map<string, ReaderSettings>());
  const timer = useRef(0);
  const scopes = scopesOf(work);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    for (const [scope, values] of pending.current) {
      // If it cannot be saved, the change still holds until the page is closed.
      void api.saveReaderSettings(scope, values).catch(() => undefined);
    }
    pending.current.clear();
  }, []);
  useEffect(() => flush, [flush]);

  const change = (scope: ScopeName, { size, ...rest }: AllSettings) => {
    if (size !== undefined) {
      const next = applyChange(sizes, scopes, scope, { size });
      setSizes(next);
      writeSizes(next);
    }
    if (Object.keys(rest).length === 0) return;
    const before = queryClient.getQueryData(queries.readerSettings.queryKey) ?? {};
    const next = applyChange(before, scopes, scope, rest);
    queryClient.setQueryData(queries.readerSettings.queryKey, next as Record<string, ReaderSettings>);
    for (const name of Object.values(scopes)) {
      if (JSON.stringify(next[name]) !== JSON.stringify(before[name])) {
        pending.current.set(name, readerSettingsSchema.parse(next[name] ?? {}));
      }
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, SAVE_DELAY_MS);
  };

  const settings = {
    ...effectiveSettings(shared ?? {}, scopes),
    size: effectiveSettings(sizes, scopes).size,
  };
  return { settings, change, ready: !isPending };
}
