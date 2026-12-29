import type { Preferences, ReaderSettings, ReaderSettingsChanges } from "@app/api-contract";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { changePreferences, changes, queries, queryClient, usePreferences } from "../api.ts";
import {
  type AllSettings,
  applyChange,
  changeScope,
  effectiveSettings,
  type ScopeName,
  type SettingsByScope,
  scopesOf,
  settingsChanges,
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

/** Sizes for every device: the ones of the account or, the first time, the ones of this device. */
export const sharedSizes = ({ readerSizes }: Preferences) => readerSizes ?? onlySizes(readSizes());

const onlySizes = (saved: SettingsByScope) =>
  Object.fromEntries(
    Object.entries(saved).flatMap(([scope, { size }]) => (size === undefined ? [] : [[scope, { size }]])),
  );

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

/** If the server does not take it, the change still holds until the page is closed. */
const saveSettings = (scope: string, values: ReaderSettingsChanges) =>
  void changes.saveReaderSettings(scope, values).catch(() => undefined);

/** Settings of one scope, for the screen where they are chosen for many works at once. */
export function useScopeSettings(scope: string) {
  const { data } = useQuery(queries.readerSettings);
  const change = (values: AllSettings) => {
    const { queryKey } = queries.readerSettings;
    const before = queryClient.getQueryData(queryKey) ?? {};
    const next = changeScope(before, scope, values);
    queryClient.setQueryData(queryKey, next as Record<string, ReaderSettings>);
    saveSettings(scope, settingsChanges(before[scope], next[scope]));
  };
  return { settings: data?.[scope] ?? {}, change };
}

/**
 * Settings for a work: the shared ones come from the server; the size of the letters, from this device unless
 * it was asked to be the same on all of them.
 */
export function useReaderSettings(work: { id: string; kind: string }) {
  const { data: shared, isPending } = useQuery(queries.readerSettings);
  const { preferences, isLoaded } = usePreferences();
  const isSizeShared = preferences.sizeByDevice === false;
  const [own, setOwn] = useState(readSizes);
  const [common, setCommon] = useState<SettingsByScope | null>(null);
  const sizes = isSizeShared ? (common ?? sharedSizes(preferences)) : own;
  const pending = useRef(new Map<string, ReaderSettingsChanges>());
  const pendingSizes = useRef<SettingsByScope | null>(null);
  const timer = useRef(0);
  const scopes = scopesOf(work);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    for (const [scope, values] of pending.current) saveSettings(scope, values);
    pending.current.clear();
    if (pendingSizes.current) void changePreferences({ readerSizes: onlySizes(pendingSizes.current) });
    pendingSizes.current = null;
  }, []);
  useEffect(() => flush, [flush]);

  const flushSoon = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, SAVE_DELAY_MS);
  };
  const change = (scope: ScopeName, { size, ...rest }: AllSettings) => {
    if (size !== undefined) {
      const next = applyChange(sizes, scopes, scope, { size });
      if (isSizeShared) {
        setCommon(next);
        pendingSizes.current = next;
        flushSoon();
      } else {
        setOwn(next);
        writeSizes(next);
      }
    }
    if (Object.keys(rest).length === 0) return;
    const before = queryClient.getQueryData(queries.readerSettings.queryKey) ?? {};
    const next = applyChange(before, scopes, scope, rest);
    queryClient.setQueryData(queries.readerSettings.queryKey, next as Record<string, ReaderSettings>);
    for (const name of Object.values(scopes)) {
      const changed = settingsChanges(before[name], next[name]);
      if (Object.keys(changed).length > 0)
        pending.current.set(name, { ...pending.current.get(name), ...changed });
    }
    flushSoon();
  };

  const settings = {
    ...effectiveSettings(shared ?? {}, scopes),
    size: effectiveSettings(sizes, scopes).size,
  };
  return { settings, change, ready: !isPending && isLoaded };
}
