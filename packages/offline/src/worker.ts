import type { Notice } from "@app/api-contract";
import { type NoticeTexts, noticeOf } from "./notices.ts";
import { type Shell, ShellKeeper } from "./shell-keeper.ts";

declare const self: ServiceWorkerGlobalScope;
/** Written by the build. */
declare const __SHELL__: Shell;
declare const __NOTICES__: { language: string; texts: NoticeTexts };

const PATIENCE_MS = 600;

const keeper = new ShellKeeper({
  shell: __SHELL__,
  caches: self.caches,
  fetcher: (...args) => self.fetch(...args),
  origin: self.location.origin,
  patienceMs: PATIENCE_MS,
});

// A new version does not wait for every page to be closed: each file has the name of its version.
self.addEventListener("install", (event) => event.waitUntil(keeper.install().then(() => self.skipWaiting())));
self.addEventListener("activate", (event) =>
  event.waitUntil(keeper.activate().then(() => self.clients.claim())),
);
self.addEventListener("fetch", (event) => {
  const answer = keeper.answer(event.request);
  if (answer) event.respondWith(answer);
});

self.addEventListener("push", (event) => {
  let notice: Notice;
  try {
    notice = event.data?.json();
  } catch {
    return;
  }
  const { title, body, tag, url } = noticeOf(notice, __NOTICES__.texts, __NOTICES__.language);
  event.waitUntil(
    self.registration.showNotification(title, { body, tag, icon: "/icon-192.png", data: { url } }),
  );
});

/** Goes to it in the app that is open, or opens it. */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? "/", self.location.origin);
  // Nothing outside the app, whatever the notice says.
  const wanted = url.origin === self.location.origin ? url.href : self.location.origin;
  const show = async () => {
    const windows = await self.clients.matchAll({ type: "window" });
    const open = windows.find(({ visibilityState }) => visibilityState === "visible") ?? windows[0];
    if (!open) return void (await self.clients.openWindow(wanted));
    // The page moves even if the browser does not let its window come to the front.
    open.postMessage({ type: "open", path: url.pathname });
    await open.focus().catch(() => {});
  };
  event.waitUntil(show());
});
