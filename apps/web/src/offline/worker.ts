/** Another version of the app has come in. The page that is open is still the one before. */
export const newVersion = {
  isReady: false,
  listeners: new Set<() => void>(),
  subscribe: (listener: () => void) => {
    newVersion.listeners.add(listener);
    return () => void newVersion.listeners.delete(listener);
  },
};

/**
 * Lets the app open without the server. Not while it is developed: it would hide the changes of the code.
 * Browsers only have it in secure pages.
 */
export function startWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const { serviceWorker } = navigator;
  const hadOne = serviceWorker.controller !== null;
  serviceWorker.addEventListener("controllerchange", () => {
    if (!hadOne || newVersion.isReady) return;
    newVersion.isReady = true;
    for (const listener of newVersion.listeners) listener();
  });
  // After the page has everything it needs, so as not to compete with it.
  const register = () => void serviceWorker.register("/sw.js").catch(() => {});
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
