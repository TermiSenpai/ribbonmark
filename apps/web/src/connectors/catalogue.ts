import {
  type ChapterSummary,
  type List,
  librarySorts,
  libraryViews,
  type WorkFilter,
  type WorkState,
  type WorkSummary,
  workStates,
} from "@app/api-contract";
import { effortOf } from "@app/content";
import { minutesOf } from "./speed.ts";

export type LibrarySort = (typeof librarySorts)[number];
export type LibraryView = (typeof libraryViews)[number];
export type MediaKind = NonNullable<WorkFilter["media"]>[number];
export const mediaKinds: MediaKind[] = ["images", "videos", "audios"];

const HOUR = 60;
const DAY_MS = 86_400_000;

/** Capitals and accents do not count when searching. */
export const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();

/** What there is to read in a work or in a chapter. */
export const progressOfWork = (work: WorkSummary) => work.reading?.workProgress ?? 0;

const hasMedia: Record<MediaKind, (work: WorkSummary) => boolean> = {
  images: ({ media }) => media.images + media.animations > 0,
  videos: ({ media }) => media.videos > 0,
  audios: ({ media }) => media.audios > 0,
};

const some = <T>(wanted: readonly T[] | undefined, has: (value: T) => boolean) =>
  !wanted || wanted.length === 0 || wanted.some(has);

export const matches = (work: WorkSummary, filter: WorkFilter): boolean =>
  some(filter.states, (state) => work.state === state) &&
  some(filter.kinds, (kind) => work.kind === kind) &&
  some(filter.genres, (genre) => work.genres.includes(genre)) &&
  some(filter.tags, (tag) => work.tags.includes(tag)) &&
  some(filter.authors, (author) => work.authors.includes(author)) &&
  some(filter.languages, (language) => work.language === language) &&
  some(filter.media, (kind) => hasMedia[kind](work)) &&
  (filter.maxMinutes === undefined || minutesOf(work) <= filter.maxMinutes) &&
  (filter.minRating === undefined || (work.rating ?? 0) >= filter.minRating);

/** The library as its address says it. */
export type LibrarySearch = {
  state?: WorkState;
  /** Only the ones on this device. */
  kept?: true;
  kind?: string[];
  genre?: string[];
  tag?: string[];
  author?: string[];
  language?: string[];
  media?: MediaKind[];
  minutes?: number;
  rating?: number;
  view?: LibraryView;
  sort?: LibrarySort;
};

const oneOf = <T extends string>(options: readonly T[], value: unknown): T | undefined =>
  options.find((option) => option === value);

/** Reads an address that anyone may have written by hand. */
export function readSearch(search: Record<string, unknown>): LibrarySearch {
  const texts = (value: unknown) =>
    (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === "string");
  const minutes = Number(search.minutes);
  const rating = Number(search.rating);
  const result = {
    state: oneOf(workStates, search.state),
    kept: search.kept === true || search.kept === "true" ? (true as const) : undefined,
    kind: texts(search.kind),
    genre: texts(search.genre),
    tag: texts(search.tag),
    author: texts(search.author),
    language: texts(search.language),
    media: texts(search.media).flatMap((value) => oneOf(mediaKinds, value) ?? []),
    minutes: Number.isInteger(minutes) && minutes > 0 ? minutes : undefined,
    rating: Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : undefined,
    view: oneOf(libraryViews, search.view),
    sort: oneOf(librarySorts, search.sort),
  };
  return Object.fromEntries(
    Object.entries(result).filter(
      ([, value]) => value !== undefined && !(Array.isArray(value) && value.length === 0),
    ),
  );
}

/** The filters of an address, without its state: that one is chosen apart. */
export const filterOf = (search: LibrarySearch): WorkFilter => ({
  ...(search.kind && { kinds: search.kind }),
  ...(search.genre && { genres: search.genre }),
  ...(search.tag && { tags: search.tag }),
  ...(search.author && { authors: search.author }),
  ...(search.language && { languages: search.language }),
  ...(search.media && { media: search.media }),
  ...(search.minutes && { maxMinutes: search.minutes }),
  ...(search.rating && { minRating: search.rating }),
});

/** The other way round, to write filters in an address. */
export const searchOf = (filter: WorkFilter): LibrarySearch => ({
  ...(filter.kinds && { kind: filter.kinds }),
  ...(filter.genres && { genre: filter.genres }),
  ...(filter.tags && { tag: filter.tags }),
  ...(filter.authors && { author: filter.authors }),
  ...(filter.languages && { language: filter.languages }),
  ...(filter.media && { media: filter.media }),
  ...(filter.maxMinutes && { minutes: filter.maxMinutes }),
  ...(filter.minRating && { rating: filter.minRating }),
});

export type Facet = { value: string; count: number };
export type Facets = Record<"kinds" | "genres" | "tags" | "authors" | "languages", Facet[]>;

export function facetsOf(works: readonly WorkSummary[]): Facets {
  const count = (values: (work: WorkSummary) => string[]): Facet[] => {
    const counts = new Map<string, number>();
    for (const value of works.flatMap(values)) counts.set(value, (counts.get(value) ?? 0) + 1);
    return [...counts]
      .map(([value, total]) => ({ value, count: total }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  };
  return {
    kinds: count(({ kind }) => [kind]),
    genres: count(({ genres }) => genres),
    tags: count(({ tags }) => tags),
    authors: count(({ authors }) => authors),
    languages: count(({ language }) => [language]),
  };
}

export function sortWorks(works: readonly WorkSummary[], sort: LibrarySort, language: string): WorkSummary[] {
  const { compare } = new Intl.Collator(language, { numeric: true, sensitivity: "base" });
  const byTitle = (a: WorkSummary, b: WorkSummary) => compare(a.title, b.title);
  const newest = (a = "", b = "") => (a === b ? 0 : a < b ? 1 : -1);
  const rules: Record<LibrarySort, (a: WorkSummary, b: WorkSummary) => number> = {
    recent: (a, b) => newest(a.reading?.readAt, b.reading?.readAt) || newest(a.addedAt, b.addedAt),
    added: (a, b) => newest(a.addedAt, b.addedAt),
    title: byTitle,
    author: (a, b) =>
      Number(a.authors.length === 0) - Number(b.authors.length === 0) ||
      compare(a.authors.join(), b.authors.join()),
    progress: (a, b) => progressOfWork(b) - progressOfWork(a),
    length: (a, b) => effortOf(a) - effortOf(b),
    rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
  };
  return works.toSorted((a, b) => rules[sort](a, b) || byTitle(a, b));
}

const wordsOf = (query: string) =>
  fold(query)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

export function hasWords(text: string, query: string): boolean {
  const folded = fold(text);
  const words = wordsOf(query);
  return words.length > 0 && words.every((word) => folded.includes(word));
}

/** Works that have every word of the query. `tag` is the one that made it appear, when its names do not say it. */
export function searchWorks(
  works: readonly WorkSummary[],
  query: string,
): { work: WorkSummary; tag?: string }[] {
  const words = wordsOf(query);
  if (words.length === 0) return [];
  const start = words.join(" ");
  return works
    .flatMap((work) => {
      const title = fold(work.title);
      const names = fold([work.originalTitle, work.series, ...work.authors].filter(Boolean).join(" "));
      const labels = [...work.tags, ...work.genres];
      const has = (text: string) => words.every((word) => text.includes(word));
      if (title.startsWith(start)) return { work, rank: 0 };
      if (has(title)) return { work, rank: 1 };
      if (has(`${title} ${names}`)) return { work, rank: 2 };
      const tag = labels.find((label) => words.some((word) => fold(label).includes(word)));
      return tag !== undefined && has(`${title} ${names} ${fold(labels.join(" "))}`)
        ? { work, rank: 3, tag }
        : [];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ rank: _, ...found }) => found);
}

export function worksOfList(list: List, works: readonly WorkSummary[]): WorkSummary[] {
  const { rules } = list;
  if (rules) return works.filter((work) => matches(work, rules));
  const byId = new Map(works.map((work) => [work.id, work]));
  return list.workIds.flatMap((id) => byId.get(id) ?? []);
}

/** Lists that are always there. */
export const builtInLists = {
  almost: (work: WorkSummary, _now: Date) => work.state === "reading" && progressOfWork(work) > 0.8,
  short: (work: WorkSummary, _now: Date) => minutesOf(work) < HOUR,
  stalled: (work: WorkSummary, now: Date) =>
    work.state === "paused" &&
    work.reading !== null &&
    now.getTime() - Date.parse(work.reading.readAt) > 30 * DAY_MS,
};
export type BuiltInList = keyof typeof builtInLists;
export const isBuiltIn = (id: string): id is BuiltInList => Object.hasOwn(builtInLists, id);

const byNumber = (a: WorkSummary, b: WorkSummary) =>
  (a.seriesNumber ?? Number.POSITIVE_INFINITY) - (b.seriesNumber ?? Number.POSITIVE_INFINITY) ||
  a.addedAt.localeCompare(b.addedAt);

export const booksOf = (series: string, works: readonly WorkSummary[]) =>
  works.filter((work) => work.series === series).sort(byNumber);

/** The book to read after this one. */
export function nextInSeries(work: WorkSummary, works: readonly WorkSummary[]): WorkSummary | undefined {
  if (!work.series) return undefined;
  const books = booksOf(work.series, works);
  const index = books.findIndex(({ id }) => id === work.id);
  return index === -1 ? undefined : books.slice(index + 1).find(({ state }) => state !== "finished");
}

export type ShelfEntry =
  { type: "work"; work: WorkSummary } | { type: "series"; name: string; works: WorkSummary[] };

/** Puts the books of the chosen series under one cover, in the place of the first one shown. */
export function groupSeries(works: readonly WorkSummary[], grouped: readonly string[]): ShelfEntry[] {
  const seen = new Set<string>();
  return works.flatMap((work): ShelfEntry | [] => {
    const { series } = work;
    if (!series || !grouped.includes(series)) return { type: "work", work };
    if (seen.has(series)) return [];
    seen.add(series);
    const books = booksOf(series, works);
    return books.length > 1 ? { type: "series", name: series, works: books } : { type: "work", work };
  });
}

export type UpdateDay = "today" | "yesterday" | "week" | "earlier";
export type Update = { work: WorkSummary; chapters: ChapterSummary[]; isNew: boolean };

/** Works with chapters not opened yet, by the day the last one arrived. */
export function updatesByDay(works: readonly WorkSummary[], seenAt: string | undefined, now: Date) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysAgo = (date: string) => {
    const added = new Date(date);
    const day = new Date(added.getFullYear(), added.getMonth(), added.getDate());
    return Math.round((today.getTime() - day.getTime()) / DAY_MS);
  };
  const dayOf = (date: string): UpdateDay => {
    const days = daysAgo(date);
    return days <= 0 ? "today" : days === 1 ? "yesterday" : days < 7 ? "week" : "earlier";
  };
  const items = works
    .filter((work) => work.state !== "dropped" && work.newChapters.length > 0)
    .map((work): Update & { latest: string } => {
      const latest = work.newChapters
        .map(({ addedAt }) => addedAt)
        .sort()
        .at(-1)!;
      return { work, chapters: work.newChapters, latest, isNew: !seenAt || latest > seenAt };
    })
    .sort((a, b) => b.latest.localeCompare(a.latest));
  const groups = Map.groupBy(items, ({ latest }) => dayOf(latest));
  return [...groups].map(([day, updates]) => ({ day, items: updates as Update[] }));
}

const FEATURED = 5;

/** The chapter that goes next in what was read last, for who opens the app to go on reading. */
export function chapterToContinue(works: readonly WorkSummary[]): string | null {
  const [last] = works
    .filter(({ state, reading, next }) => state === "reading" && reading && next)
    .sort((a, b) => b.reading!.readAt.localeCompare(a.reading!.readAt));
  return last?.next?.id ?? null;
}

/** Works to go on with or to start, the most likely one first. */
export function featuredOf(works: readonly WorkSummary[]): WorkSummary[] {
  const byReading = works
    .filter((work) => work.reading)
    .sort((a, b) => b.reading!.readAt.localeCompare(a.reading!.readAt));
  const reading = byReading.filter(({ state }) => state === "reading");
  const nextBooks = byReading
    .filter(({ state }) => state === "finished")
    .flatMap((work) => nextInSeries(work, works) ?? [])
    .filter(({ state }) => state === "pending");
  const waiting = works
    .filter(({ state }) => state === "pending")
    .sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  const chosen = [
    ...reading.slice(0, 1),
    ...nextBooks.slice(0, 1),
    ...waiting.slice(0, 3),
    ...reading.slice(1),
  ];
  return [...new Set(chosen.length > 0 ? chosen : byReading.slice(0, 1))].slice(0, FEATURED);
}
