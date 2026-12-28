import type { Creation, HistoryEntry, TrashItem, WorkInput } from "@app/api-contract";
import type { ReadingDirection, ReadingProfile, WorkKind, WorkStatus } from "@app/content";
import type { BadgeTone } from "@app/ui";
import type { TFunction } from "i18next";
import type { Finding } from "../writing/checks.ts";
import type { DraftStatus } from "../writing/draft-keeper.ts";

const LANGUAGES = [
  "es",
  "ca",
  "gl",
  "eu",
  "en",
  "fr",
  "de",
  "it",
  "pt",
  "ja",
  "ko",
  "zh",
  "ru",
  "uk",
  "pl",
  "nl",
  "sv",
  "ro",
  "el",
  "tr",
  "ar",
  "he",
  "hi",
  "la",
];

/** Languages a work can be in, by name. The one it has is always there, even if it is a rare one. */
export function languageOptions(uiLanguage: string, current: string) {
  const names = new Intl.DisplayNames(uiLanguage, { type: "language" });
  const nameOf = (code: string) => {
    const name = names.of(code) ?? code;
    return name.charAt(0).toLocaleUpperCase(uiLanguage) + name.slice(1);
  };
  return [...new Set([...LANGUAGES, current])]
    .map((value) => ({ value, label: nameOf(value) }))
    .sort((one, other) => one.label.localeCompare(other.label, uiLanguage));
}

/** Names written in one line, separated by commas. */
export const namesIn = (text: string): string[] => [
  ...new Set(
    text
      .split(/[,;\n]/)
      .map((name) => name.trim())
      .filter(Boolean),
  ),
];

export const wordsText = (words: number, language: string, t: TFunction) =>
  t("data.words", { count: words, number: new Intl.NumberFormat(language).format(words) });

export function creationState({ published, pending }: Pick<Creation, "published" | "pending">, t: TFunction) {
  const [label, tone]: [string, BadgeTone] =
    published === 0
      ? [t("create.unpublished"), "warning"]
      : pending > 0
        ? [t("create.pending"), "info"]
        : [t("create.published"), "success"];
  return { label, tone };
}

/** The data of a work as it is written in its form: everything is text until it is sent. */
export type WorkForm = {
  title: string;
  originalTitle: string;
  authors: string;
  synopsis: string;
  kind: WorkKind;
  readingProfile: ReadingProfile;
  readingDirection: ReadingDirection;
  status: WorkStatus;
  language: string;
  genres: string;
  tags: string;
  series: string;
  seriesNumber: string;
  year: string;
  ageRating: string;
  contentWarnings: string;
};

export const formOf = (work: WorkInput, language: string): WorkForm => ({
  title: work.title,
  originalTitle: work.originalTitle ?? "",
  authors: work.authors.join(", "),
  synopsis: work.synopsis,
  kind: work.kind,
  readingProfile: work.readingProfile,
  readingDirection: work.readingDirection,
  status: work.status,
  language: work.language,
  genres: work.genres.join(", "),
  tags: work.tags.join(", "),
  series: work.series ?? "",
  seriesNumber:
    work.seriesNumber === null
      ? ""
      : new Intl.NumberFormat(language, { useGrouping: false }).format(work.seriesNumber),
  year: work.year === null ? "" : String(work.year),
  ageRating: work.ageRating ?? "",
  contentWarnings: work.contentWarnings.join(", "),
});

export type FormProblem = "title" | "seriesNumber" | "year";

/** What the form says, ready to be sent, or what is wrong in it. */
export function readForm(
  form: WorkForm,
  before: WorkInput,
): { work: WorkInput; problems?: never } | { problems: FormProblem[]; work?: never } {
  const text = (value: string) => value.trim() || null;
  const number = (value: string) => (value.trim() ? Number(value.trim().replace(",", ".")) : null);
  const seriesNumber = number(form.seriesNumber);
  const year = number(form.year);
  const problems: FormProblem[] = [];
  if (!form.title.trim()) problems.push("title");
  if (seriesNumber !== null && !Number.isFinite(seriesNumber)) problems.push("seriesNumber");
  if (year !== null && !(Number.isInteger(year) && year >= -5000 && year <= 9999)) problems.push("year");
  if (problems.length > 0) return { problems };
  return {
    work: {
      ...before,
      title: form.title.trim(),
      originalTitle: text(form.originalTitle),
      authors: namesIn(form.authors),
      synopsis: form.synopsis.trim(),
      kind: form.kind,
      readingProfile: form.readingProfile,
      readingDirection: form.readingDirection,
      status: form.status,
      language: form.language,
      genres: namesIn(form.genres),
      tags: namesIn(form.tags),
      series: text(form.series),
      seriesNumber,
      year,
      ageRating: text(form.ageRating),
      contentWarnings: namesIn(form.contentWarnings),
    },
  };
}

/** Days until something in the trash is deleted for good. */
export const daysLeft = ({ expiresAt }: Pick<TrashItem, "expiresAt">, now = new Date()) =>
  Math.max(0, Math.ceil((Date.parse(expiresAt) - now.getTime()) / 86_400_000));

export function trashTitle(item: TrashItem, t: TFunction): string {
  if (item.type === "work") return item.title ?? "";
  const place = { work: item.workTitle ?? "", number: item.number ?? "" };
  return item.title
    ? t("trash.chapterTitled", { ...place, title: item.title })
    : t("trash.chapterName", place);
}

/** Day and time, with today and yesterday by their names. */
export function momentText(date: Date, language: string, t: TFunction, now = new Date()): string {
  const start = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const days = Math.round((start(now) - start(date)) / 86_400_000);
  const day =
    days === 0
      ? t("updates.today")
      : days === 1
        ? t("updates.yesterday")
        : new Intl.DateTimeFormat(language, {
            day: "numeric",
            month: "long",
            ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
          }).format(date);
  const time = new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit" }).format(date);
  return t("write.at", { day, time });
}

export function entryTitle({ kind, createdAt }: HistoryEntry, language: string, t: TFunction): string {
  const date = momentText(new Date(createdAt), language, t);
  return kind === "published"
    ? t("write.publishedAt", { date: date.charAt(0).toLocaleLowerCase(language) + date.slice(1) })
    : date;
}

/** How the text is saved, in a few words. */
export function statusText(status: DraftStatus, timeAgo: (date: string) => string, t: TFunction): string {
  switch (status.state) {
    case "pending":
    case "saving":
      return t("write.saving");
    case "offline":
      return t("write.offline");
    case "conflict":
      return t("write.conflict");
    case "failed":
      return t("write.failed");
    default:
      return status.savedAt ? t("write.savedAgo", { time: timeAgo(status.savedAt) }) : "";
  }
}

export function findingText({ kind, count }: Finding, t: TFunction): string {
  switch (kind) {
    case "uploads":
      return t("write.checkUploads");
    case "empty":
      return t("write.checkEmpty");
    case "alt":
      return t("write.checkAlt", { count });
    case "missing":
      return t("write.checkMissing", { count });
  }
}
