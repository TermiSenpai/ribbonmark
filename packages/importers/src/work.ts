import {
  type ReadingDirection,
  type ReadingProfile,
  readingDirections,
  readingProfiles,
  usualReading,
  type WorkKind,
  type WorkStatus,
  workKinds,
  workStatuses,
} from "@app/content";
import { parse } from "yaml";
import type { ImportWarning } from "./warnings.ts";

export type WorkMetadata = {
  title: string | null;
  originalTitle: string | null;
  authors: string[];
  language: string;
  kind: WorkKind;
  readingProfile: ReadingProfile;
  readingDirection: ReadingDirection;
  status: WorkStatus;
  synopsis: string;
  genres: string[];
  tags: string[];
  contentWarnings: string[];
  series: string | null;
  seriesNumber: number | null;
  year: number | null;
  /** Minimum age, as "12", or the name of a rating. */
  ageRating: string | null;
};

const defaults = (): WorkMetadata => ({
  title: null,
  originalTitle: null,
  authors: [],
  language: "es",
  kind: "novel",
  readingProfile: "flow",
  readingDirection: "ltr",
  status: "ongoing",
  synopsis: "",
  genres: [],
  tags: [],
  contentWarnings: [],
  series: null,
  seriesNumber: null,
  year: null,
  ageRating: null,
});

export function parseWork(source: string): { work: WorkMetadata; warnings: ImportWarning[] } {
  const unreadable = { work: defaults(), warnings: [{ code: "work.unreadable" } as const] };
  let raw: unknown;
  try {
    raw = parse(source);
  } catch {
    return unreadable;
  }
  if (raw !== null && raw !== undefined && (typeof raw !== "object" || Array.isArray(raw))) return unreadable;
  const { work, warnings } = readFields(raw ?? {});
  return { work: { ...defaults(), ...usualReading(work.kind ?? "novel"), ...work }, warnings };
}

/** The data that are there and can be understood. */
export function readFields(raw: unknown): { work: Partial<WorkMetadata>; warnings: ImportWarning[] } {
  const work: Partial<WorkMetadata> = {};
  if (typeof raw !== "object" || raw === null) return { work, warnings: [] };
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
  const number = (value: unknown) => {
    const converted = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
    return typeof converted === "number" && Number.isFinite(converted) ? converted : undefined;
  };
  const list = (value: unknown) => {
    const items = (Array.isArray(value) ? value : [value]).map(text);
    return items.every((item) => item !== undefined) ? items.filter((item) => item !== "") : undefined;
  };
  const oneOf =
    <T extends string>(options: readonly T[]) =>
    (value: unknown) =>
      options.find((option) => option === value);

  read("title", text, (value) => (work.title = value || null));
  read("originalTitle", text, (value) => (work.originalTitle = value || null));
  read("authors", list, (value) => (work.authors = value));
  read("language", text, (value) => (work.language = value));
  read("kind", oneOf(workKinds), (value) => (work.kind = value));
  read("readingProfile", oneOf(readingProfiles), (value) => (work.readingProfile = value));
  read("readingDirection", oneOf(readingDirections), (value) => (work.readingDirection = value));
  read("status", oneOf(workStatuses), (value) => (work.status = value));
  read("synopsis", text, (value) => (work.synopsis = value));
  read("genres", list, (value) => (work.genres = value));
  read("tags", list, (value) => (work.tags = value));
  read("contentWarnings", list, (value) => (work.contentWarnings = value));
  read("series", text, (value) => (work.series = value || null));
  read("seriesNumber", number, (value) => (work.seriesNumber = value));
  read("year", number, (value) => (work.year = Math.trunc(value)));
  read("ageRating", text, (value) => (work.ageRating = value.replace(/^\+/, "") || null));
  return { work, warnings };
}
