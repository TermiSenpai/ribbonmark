import { useSyncExternalStore } from "react";

export type ColorMode = "light" | "dark";
const KEY = "color-mode";
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();

const current = (): ColorMode => {
  const chosen = document.documentElement.dataset.mode;
  if (chosen === "light" || chosen === "dark") return chosen;
  return systemDark.matches ? "dark" : "light";
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  systemDark.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    systemDark.removeEventListener("change", listener);
  };
}

function setMode(mode: ColorMode) {
  // Choosing what the system already says goes back to following the system.
  const followsSystem = systemDark.matches === (mode === "dark");
  if (followsSystem) delete document.documentElement.dataset.mode;
  else document.documentElement.dataset.mode = mode;
  try {
    if (followsSystem) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, mode);
  } catch {
    // The choice lasts until the page is closed.
  }
  for (const listener of listeners) listener();
}

export function useColorMode() {
  const mode = useSyncExternalStore(subscribe, current);
  return { mode, toggle: () => setMode(mode === "dark" ? "light" : "dark") };
}
