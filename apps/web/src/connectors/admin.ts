import type { Library, Network, Permissions, ServerEvent, Task } from "@app/api-contract";
import { formatTimeAgo } from "@app/i18n";
import type { TFunction } from "i18next";
import { dateOf, dayOf } from "../days.ts";
import { eventCodeText } from "../i18n.ts";
import { dayTitle } from "./activity.ts";
import { sizeText } from "./files.ts";

/** The first library has no name until somebody gives it one. */
export const libraryName = ({ name }: Pick<Library, "name">, t: TFunction) => name || t("admin.yourLibrary");

/** The libraries that somebody sees, or will see. */
export function librariesText(
  { role, libraryIds }: Pick<Permissions, "role" | "libraryIds">,
  libraries: readonly Library[],
  language: string,
  t: TFunction,
): string {
  const seen = libraries.filter(({ id }) => libraryIds.includes(id));
  if (role === "admin" || (seen.length > 0 && seen.length === libraries.length)) return t("people.all");
  if (seen.length === 0) return t("people.none");
  return new Intl.ListFormat(language).format(seen.map((library) => libraryName(library, t)));
}

export function momentText(date: Date, language: string, t: TFunction, now = new Date()): string {
  const time = new Intl.DateTimeFormat(language, { hour: "numeric", minute: "2-digit" }).format(date);
  return t("admin.dayTime", { day: dayTitle(dayOf(date), dayOf(now), language, t), time });
}

export function taskText(task: Task, language: string, t: TFunction, now = new Date()): string {
  if (task.state === "running" || !task.finishedAt) return t("tasks.now");
  const when = formatTimeAgo(new Date(task.finishedAt), language, t, now);
  if (task.state === "failed") {
    const why = t(task.error === "folder.notFound" ? "tasks.folderMissing" : "tasks.unexpected");
    return t("tasks.problem", { why, when: when.charAt(0).toLocaleUpperCase(language) + when.slice(1) });
  }
  const amount = task.amount ?? 0;
  const what = {
    folders: () => t(amount > 0 ? "tasks.changed" : "tasks.unchanged"),
    backup: () => sizeText(amount, language),
    trash: () => (amount > 0 ? t("tasks.removed", { count: amount }) : t("tasks.nothing")),
    media: () => (amount > 0 ? t("tasks.removed", { count: amount }) : t("tasks.nothing")),
    catalogs: () => t(amount > 0 ? "tasks.brought" : "tasks.noChapters", { count: amount }),
  }[task.kind]();
  return t("tasks.result", { what, when });
}

/** When the daily copy is made, by the clock of the server. */
export function hourOptions(language: string, t: TFunction) {
  const format = new Intl.DateTimeFormat(language, { hour: "numeric", minute: "2-digit" });
  return Array.from({ length: 24 }, (_, hour) => ({
    value: String(hour),
    label: t("backups.at", { hour: format.format(new Date(2026, 0, 1, hour)) }),
  }));
}

/** What has happened, in the order it comes, under the name of each day. */
export function eventDays(events: readonly ServerEvent[], language: string, t: TFunction, now = new Date()) {
  const days: { day: string; title: string; events: ServerEvent[] }[] = [];
  for (const event of events) {
    const day = dayOf(new Date(event.at));
    const last = days.at(-1);
    if (last?.day === day) last.events.push(event);
    else days.push({ day, title: dayTitle(day, dayOf(now), language, t), events: [event] });
  }
  return days;
}

/** The day of a copy, which is its name. */
export const dayText = (day: string, language: string) =>
  new Intl.DateTimeFormat(language, { dateStyle: "long" }).format(dateOf(day));

const isDay = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text);

export function eventText({ code, detail, amount }: ServerEvent, language: string, t: TFunction): string {
  return eventCodeText(t, code, {
    detail: detail && isDay(detail) ? dayText(detail, language) : (detail ?? ""),
    amount: String(amount ?? 0),
    size: sizeText(amount ?? 0, language),
  });
}

/** An address that only this same computer understands. */
export const isOnlyHere = ({ hostname }: URL | Location) =>
  hostname === "localhost" || hostname === "[::1]" || hostname.startsWith("127.");

/** A page of the app as another device has to ask for it. */
export function addressFor(path: string, here: URL | Location, network: Network | undefined): string {
  const [address] = network?.open ? network.addresses : [];
  return new URL(path, isOnlyHere(here) && address ? address : here.origin).href;
}

/** Where whoever is invited has to go. */
export const invitationLink = (token: string, here: URL | Location, network: Network | undefined) =>
  addressFor(`/invitation/${token}`, here, network);

const DAY_MS = 86_400_000;
export const daysLeft = (expiresAt: string, now = new Date()) =>
  Math.max(1, Math.ceil((new Date(expiresAt).getTime() - now.getTime()) / DAY_MS));
