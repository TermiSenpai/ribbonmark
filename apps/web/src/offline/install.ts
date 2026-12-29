import { useSyncExternalStore } from "react";

/** Not every browser has it, so the types do not know it. */
type InstallPrompt = Event & { prompt: () => Promise<{ outcome: "accepted" | "dismissed" }> };

let prompt: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const set = (next: InstallPrompt | null) => {
  prompt = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The browser says it once, soon after opening the page. */
export function listenForInstall() {
  window.addEventListener("beforeinstallprompt", (event) => {
    // It is offered where it makes sense, not on top of what is being read.
    event.preventDefault();
    set(event as InstallPrompt);
  });
  window.addEventListener("appinstalled", () => set(null));
}

const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches;
/** Only Safari on phones and tablets has this. There the app is installed by hand. */
const isByHand = () => (navigator as { standalone?: boolean }).standalone === false;

/** How the app can be installed here, if it can. */
export function useInstall(): { how: "ask" | "byHand" | null; ask: () => void } {
  const asked = useSyncExternalStore(subscribe, () => prompt);
  const how = isInstalled() ? null : asked ? "ask" : isByHand() ? "byHand" : null;
  return {
    how,
    ask: () => {
      // It can only be used once.
      void asked?.prompt();
      set(null);
    },
  };
}
