import { parse } from "yaml";
import type { ImportWarning } from "./warnings.ts";

export const workKinds = [
  "novel",
  "light-novel",
  "short-story",
  "manga",
  "comic",
  "webtoon",
  "artbook",
  "magazine",
  "other",
] as const;
export const readingProfiles = ["flow", "paged", "strip", "fixed"] as const;
export const workStatuses = ["ongoing", "completed", "hiatus", "cancelled"] as const;

export type WorkMetadata = {
  title: string | null;
  authors: string[];
  language: string;
  kind: (typeof workKinds)[number];
  readingProfile: (typeof readingProfiles)[number];
  status: (typeof workStatuses)[number];
  synopsis: string;
  genres: string[];
  tags: string[];
  contentWarnings: string[];
};

const defaults = (): WorkMetadata => ({
  title: null,
  authors: [],
  language: "es",
  kind: "novel",
  readingProfile: "flow",
  status: "ongoing",
  synopsis: "",
  genres: [],
  tags: [],
  contentWarnings: [],
});

export function parseWork(source: string): { work: WorkMetadata; warnings: ImportWarning[] } {
  const work = defaults();
  let raw: unknown;
  try {
    raw = parse(source);
  } catch {
    return { work, warnings: [{ code: "work.unreadable" }] };
  }
  if (raw === null || raw === undefined) return { work, warnings: [] };
  if (typeof raw !== "object" || Array.isArray(raw)) {
    return { work, warnings: [{ code: "work.unreadable" }] };
  }

  const fields = raw as Record<string, unknown>;
  const warnings: ImportWarning[] = [];
  const read = <T>(name: string, convert: (value: unknown) => T | undefined, apply: (value: T) => void) => {
    const value = fields[name];
    if (value === undefined || value === null) return;
    const converted = convert(value);
    if (converted === undefined) warnings.push({ code: "work.invalidField", detail: name });
    else apply(converted);
  };

  const text = (value: unknown) =>
    typeof value === "string" || typeof value === "number" ? String(value).trim() : undefined;
  const list = (value: unknown) => {
    const items = (Array.isArray(value) ? value : [value]).map(text);
    return items.every((item) => item !== undefined) ? items.filter((item) => item !== "") : undefined;
  };
  const oneOf =
    <T extends string>(options: readonly T[]) =>
    (value: unknown) =>
      options.find((option) => option === value);

  read("title", text, (value) => (work.title = value || null));
  read("authors", list, (value) => (work.authors = value));
  read("language", text, (value) => (work.language = value));
  read("kind", oneOf(workKinds), (value) => (work.kind = value));
  read("readingProfile", oneOf(readingProfiles), (value) => (work.readingProfile = value));
  read("status", oneOf(workStatuses), (value) => (work.status = value));
  read("synopsis", text, (value) => (work.synopsis = value));
  read("genres", list, (value) => (work.genres = value));
  read("tags", list, (value) => (work.tags = value));
  read("contentWarnings", list, (value) => (work.contentWarnings = value));
  return { work, warnings };
}
