import type { ApiClient, Notice } from "@app/api-contract";
import { type NoticeTexts, noticeOf } from "@app/offline";
import { useCallback, useEffect, useState } from "react";
import { i18n } from "../i18n.ts";

/** Why this device cannot receive them, or whether it does. */
export type NoticeState = "insecure" | "install" | "unsupported" | "blocked" | "off" | "on";
type NoticeApi = Pick<ApiClient, "getNotices" | "receiveNotices" | "stopNotices">;

/** What the browser says before asking for anything. Null when they are possible. */
export function whyNot(page: {
  isSecure: boolean;
  hasPush: boolean;
  /** Safari on phones and tablets, outside the installed app. */
  isInSafari: boolean;
  permission: NotificationPermission;
}): Exclude<NoticeState, "off" | "on"> | null {
  if (!page.isSecure) return "insecure";
  if (!page.hasPush) return page.isInSafari ? "install" : "unsupported";
  return page.permission === "denied" ? "blocked" : null;
}

const thisPage = () =>
  whyNot({
    isSecure: window.isSecureContext,
    hasPush: "PushManager" in window && "serviceWorker" in navigator && "Notification" in window,
    isInSafari: (navigator as { standalone?: boolean }).standalone === false,
    permission: "Notification" in window ? Notification.permission : "default",
  });

const registration = () => navigator.serviceWorker?.getRegistration();

/** The browser gives the address, and the server keeps it with this session. */
async function subscribe(api: NoticeApi, publicKey: string): Promise<boolean> {
  const manager = (await registration())?.pushManager;
  if (!manager) return false;
  const options = { userVisibleOnly: true, applicationServerKey: publicKey };
  const address = await manager.subscribe(options).catch(async () => {
    // The one there was belongs to another server, or to this one with other keys.
    await (await manager.getSubscription())?.unsubscribe();
    return manager.subscribe(options);
  });
  const { endpoint, keys } = address.toJSON();
  const { p256dh, auth } = keys ?? {};
  if (!endpoint || !p256dh || !auth) return false;
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  await api.receiveNotices({ endpoint, keys: { p256dh, auth }, timeZone });
  return true;
}

/** Browsers change the address from time to time, and people travel. */
export async function renewNotices(api: NoticeApi) {
  if (thisPage() !== null || Notification.permission !== "granted" || !(await registration())) return;
  const { publicKey, endpoint } = await api.getNotices();
  if (endpoint !== null) await subscribe(api, publicKey);
}

/** Whoever comes in next in this browser has not asked for anything. */
export async function forgetNotices() {
  const address = await (await registration())?.pushManager?.getSubscription();
  await address?.unsubscribe();
}

/** From the page itself, for what it does while nobody looks at it. */
export async function showNotice(notice: Notice) {
  const worker = await registration();
  if (document.visibilityState === "visible" || !(await worker?.pushManager?.getSubscription())) return;
  const texts: NoticeTexts = Object.assign(
    {},
    // From the last one behind to the one in use.
    ...i18n.languages.toReversed().map((code) => i18n.getResource(code, "translation", "notices")),
  );
  const { title, body, tag, url } = noticeOf(notice, texts, i18n.language);
  await worker?.showNotification(title, { body, tag, icon: "/icon-192.png", data: { url } });
}

/** A notice was touched while the app was open. */
export function listenForNotices(open: (path: string) => void) {
  navigator.serviceWorker?.addEventListener("message", ({ data }) => {
    if (data?.type === "open" && typeof data.path === "string") open(data.path);
  });
}

/** Null while it is not known, or while the server cannot be asked. */
export function useNotices(api: NoticeApi) {
  const [state, setState] = useState<NoticeState | null>(null);
  const [failed, setFailed] = useState(false);
  const look = useCallback(async () => {
    const problem = thisPage();
    if (problem) return setState(problem);
    const worker = await registration();
    if (!worker) return setState("unsupported");
    const [{ endpoint }, address] = await Promise.all([
      api.getNotices(),
      worker.pushManager.getSubscription(),
    ]);
    setState(endpoint !== null && address?.endpoint === endpoint ? "on" : "off");
  }, [api]);
  useEffect(() => void look().catch(() => setState(null)), [look]);

  const change = async (on: boolean) => {
    setFailed(false);
    // It moves at once, as every switch, and goes back if it could not be.
    setState(on ? "on" : "off");
    try {
      if (on) {
        if ((await Notification.requestPermission()) !== "granted") return await look();
        const { publicKey } = await api.getNotices();
        if (!(await subscribe(api, publicKey))) throw new Error("No address");
      } else {
        await api.stopNotices();
        await forgetNotices();
      }
    } catch {
      setFailed(true);
      setState(on ? "off" : "on");
    }
  };
  return { state, failed, change };
}
