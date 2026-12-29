import { useQuery } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { changePreferences, queries } from "./api.ts";
import { speak } from "./language.ts";
import { applyLook, followWidth } from "./look.ts";

export type ColorMode = "light" | "dark";
const OLD_KEY = "color-mode";
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();

const systemMode = (): ColorMode => (systemDark.matches ? "dark" : "light");
const current = (): ColorMode => {
  const chosen = document.documentElement.dataset.mode;
  return chosen === "light" || chosen === "dark" ? chosen : systemMode();
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  systemDark.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    systemDark.removeEventListener("change", listener);
  };
}

/** Choosing what the device already says goes back to following it. */
const toggleMode = () => {
  const wanted = current() === "dark" ? "light" : "dark";
  void changePreferences({ colorMode: wanted === systemMode() ? "auto" : wanted });
};

export function useColorMode() {
  return {
    /** The one in view. */
    mode: useSyncExternalStore(subscribe, current),
    systemMode: useSyncExternalStore(subscribe, systemMode),
    toggle: toggleMode,
  };
}

/** Dresses the page as whoever reads chose. For the whole app, once. */
export function useLook(isSignedIn: boolean) {
  const { data: preferences } = useQuery({ ...queries.preferences, enabled: isSignedIn });
  useEffect(followWidth, []);
  useLayoutEffect(() => {
    if (!preferences) return;
    if (preferences.colorMode === undefined) takeOldMode();
    applyLook(preferences);
    for (const listener of listeners) listener();
  }, [preferences]);
  const language = preferences?.language;
  useEffect(() => {
    if (language) void speak(language);
  }, [language]);
}

/** The mode used to be kept only on the device. */
function takeOldMode() {
  try {
    const mode = localStorage.getItem(OLD_KEY);
    localStorage.removeItem(OLD_KEY);
    if (mode === "light" || mode === "dark") void changePreferences({ colorMode: mode });
  } catch {
    // There was nothing kept.
  }
}
