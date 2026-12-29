import type {
  ChapterPart,
  ImportPlan,
  ImportUnit,
  MediaCounts,
  ReadChapter,
  ReadText,
  WorkInput,
} from "@app/api-contract";
import { numberChapters, usualReading } from "@app/content";
import type { TFunction } from "i18next";

/** A work from each file, all of them in a new one, after the chapters of another, or in its place. */
export type Destination = "each" | "new" | "add" | "replace";
/** What is done with a file. When all go to the same work, it only matters whether it is left out. */
export type UnitChoice = "new" | "replace" | "skip";

export type ReviewChapter = {
  id: string;
  title: string | null;
  included: boolean;
  words: number;
  media: MediaCounts;
  parts: ChapterPart[];
  /** Its first block is the title that it has now. */
  startsWithTitle?: boolean;
};

/** What has been decided about an import before it is saved. */
export type Review = {
  destination: Destination;
  /** The work that is added to or replaced. */
  workId: string | null;
  /** Where new works go, if there are several libraries. */
  libraryId?: string;
  /** Number of the first chapter, in a work that already has others. */
  next?: number;
  units: Record<number, UnitChoice>;
  chapters: ReviewChapter[];
  selected: string[];
  isEdited: boolean;
  /** Files that the chapters come from, and how they were divided. */
  source: string;
};

export type ChosenCover = { unit: number } | "sent" | null;
export type ReviewData = { work: WorkInput; cover: ChosenCover };

const replaceable = (unit: ImportUnit) => unit.duplicates.find((work) => work.replaceable);
const isReadable = (unit: ImportUnit) => unit.error === null;

export function destinationsOf(units: readonly ImportUnit[]): Destination[] {
  const readable = units.filter(isReadable);
  if (readable.length > 1) return ["each", "new", "add"];
  return [...(readable.some(replaceable) ? ["replace" as const] : []), "new", "add"];
}

export function startReview(units: readonly ImportUnit[]): Review {
  const [destination] = destinationsOf(units) as [Destination];
  const choices: Record<number, UnitChoice> = {};
  units.forEach((unit, index) => {
    if (isReadable(unit)) choices[index] = replaceable(unit) ? "replace" : "new";
  });
  const workId = destination === "replace" ? replaceable(units.find(isReadable)!)!.workId : null;
  return withChapters(
    { destination, workId, units: choices, chapters: [], selected: [], isEdited: false, source: "" },
    units,
  );
}

export const withDestination = (
  review: Review,
  units: readonly ImportUnit[],
  destination: Destination,
  workId: string | null = null,
): Review => withChapters({ ...review, destination, workId }, units);

/** Chapters as they are in the files. What was changed by hand stays while the files are the same. */
export function withChapters(review: Review, units: readonly ImportUnit[]): Review {
  const chosen = includedUnits(review, units);
  const source = JSON.stringify(
    chosen.map((index) => [index, units[index]!.chapters.length, units[index]!.pattern]),
  );
  if (source === review.source) return review;
  const chapters = chosen.flatMap((unit) =>
    units[unit]!.chapters.map((chapter, index) => reviewed(chapter, unit, index)),
  );
  return { ...review, source, chapters, selected: [], isEdited: false };
}

const reviewed = ({ title, words, media }: ReadChapter, unit: number, chapter: number): ReviewChapter => ({
  id: `${unit}-${chapter}`,
  title,
  included: words > 0 || Object.values(media).some((count) => count > 0),
  words,
  media,
  parts: [{ unit, chapter }],
});

export const includedUnits = (review: Review, units: readonly ImportUnit[]): number[] =>
  units.flatMap((unit, index) =>
    isReadable(unit) && (review.units[index] ?? "new") !== "skip" ? [index] : [],
  );

/** Number and title of every chapter, as the reader will see them. The ones left out have no number. */
export function numbered(chapters: readonly ReviewChapter[], next?: number) {
  const included = chapters.filter((chapter) => chapter.included);
  const { first, titles } = numberChapters(
    included.map(({ title }) => title?.trim() || null),
    next,
  );
  let place = 0;
  return chapters.map((chapter) => {
    if (!chapter.included) return { number: null, title: chapter.title };
    const index = place++;
    return { number: first + index, title: titles[index]! };
  });
}

const edited = (review: Review, chapters: ReviewChapter[], selected = review.selected): Review => ({
  ...review,
  chapters,
  selected,
  isEdited: true,
});

export const selectChapter = (review: Review, id: string): Review => ({
  ...review,
  selected: review.selected.includes(id)
    ? review.selected.filter((other) => other !== id)
    : [...review.selected, id],
});

export const toggleChapter = (review: Review, ids: readonly string[], included: boolean): Review =>
  edited(
    review,
    review.chapters.map((chapter) => (ids.includes(chapter.id) ? { ...chapter, included } : chapter)),
  );

export const renameChapter = (review: Review, id: string, title: string): Review =>
  edited(
    review,
    review.chapters.map((chapter) => (chapter.id === id ? { ...chapter, title: title || null } : chapter)),
  );

export function moveChapter(review: Review, id: string, to: number): Review {
  const moved = review.chapters.find((chapter) => chapter.id === id);
  if (!moved) return review;
  const others = review.chapters.filter((chapter) => chapter !== moved);
  return edited(review, [...others.slice(0, to), moved, ...others.slice(to)]);
}

export function joinSelected(review: Review): Review {
  const chosen = review.chapters.filter(({ id }) => review.selected.includes(id));
  const [first] = chosen;
  if (!first || chosen.length < 2) return review;
  const parts: ChapterPart[] = [];
  for (const part of chosen.flatMap((chapter) => chapter.parts)) {
    const last = parts.at(-1);
    const follows =
      last?.to !== undefined &&
      last.unit === part.unit &&
      last.chapter === part.chapter &&
      last.to === part.from;
    // Two pieces of the same text that were divided here.
    if (follows) parts[parts.length - 1] = partOf(last, last.from, part.to);
    else parts.push(part);
  }
  const joined: ReviewChapter = {
    ...first,
    included: chosen.some(({ included }) => included),
    words: chosen.reduce((sum, { words }) => sum + words, 0),
    media: chosen.map(({ media }) => media).reduce(sumMedia),
    parts,
  };
  const chapters = review.chapters.flatMap((chapter) =>
    chapter === first ? [joined] : chosen.includes(chapter) ? [] : [chapter],
  );
  return edited(review, chapters, [first.id]);
}

const partOf = ({ unit, chapter }: ChapterPart, from: number | undefined, to: number | undefined) => ({
  unit,
  chapter,
  ...(from ? { from } : {}),
  ...(to === undefined ? {} : { to }),
});

const NO_MEDIA: MediaCounts = { images: 0, animations: 0, videos: 0, audios: 0 };
const sumMedia = (one: MediaCounts, other: MediaCounts): MediaCounts => ({
  images: one.images + other.images,
  animations: one.animations + other.animations,
  videos: one.videos + other.videos,
  audios: one.audios + other.audios,
});

/** A block of a chapter, with the part of the files that it comes from. */
export type ReviewBlock = ReadText["blocks"][number] & { part: number; block: number };

/** The text of a chapter, from the ones of its parts in the same order. */
export function reviewText(
  { parts, startsWithTitle }: ReviewChapter,
  texts: readonly ReadText[],
): ReviewBlock[] {
  const blocks = parts.flatMap(({ from = 0, to }, part) =>
    (texts[part]?.blocks ?? [])
      .slice(from, to)
      .map((block, index) => ({ ...block, part, block: from + index })),
  );
  return startsWithTitle ? blocks.slice(1) : blocks;
}

/** Another chapter begins at a block, which gives it its title if it is one. */
export function splitChapter(
  review: Review,
  id: string,
  content: readonly ReviewBlock[],
  at: number,
): Review {
  const chapter = review.chapters.find((candidate) => candidate.id === id);
  const cut = content[at];
  if (!chapter || !cut || at === 0) return review;
  const { parts } = chapter;
  const middle = parts[cut.part]!;
  const isInside = cut.block > (middle.from ?? 0);
  const before = [...parts.slice(0, cut.part), ...(isInside ? [partOf(middle, middle.from, cut.block)] : [])];
  const after = [partOf(middle, cut.block, middle.to), ...parts.slice(cut.part + 1)];
  const hasTitle = cut.type === "heading" && cut.text.trim() !== "" && at + 1 < content.length;
  const next: ReviewChapter = {
    id: freeId(review.chapters, id),
    title: hasTitle ? cut.text.trim().slice(0, MAX_TITLE) : null,
    included: chapter.included,
    ...countOf(content.slice(hasTitle ? at + 1 : at)),
    parts: after,
    ...(hasTitle ? { startsWithTitle: true } : {}),
  };
  const chapters = review.chapters.flatMap((other) =>
    other === chapter ? [{ ...chapter, ...countOf(content.slice(0, at)), parts: before }, next] : [other],
  );
  return edited(review, chapters, [next.id]);
}

const MAX_TITLE = 300;

const countOf = (blocks: readonly ReviewBlock[]) => ({
  words: blocks.reduce((sum, { words }) => sum + words, 0),
  media: blocks.map(({ media }) => media ?? NO_MEDIA).reduce(sumMedia, NO_MEDIA),
});

function freeId(chapters: readonly ReviewChapter[], id: string): string {
  const used = new Set(chapters.map((chapter) => chapter.id));
  let copy = 2;
  while (used.has(`${id}.${copy}`)) copy++;
  return `${id}.${copy}`;
}

/** What the files say about the work, the first of them that says it. */
export function dataOf(review: Review, units: readonly ImportUnit[], language: string): ReviewData {
  const chosen = includedUnits(review, units);
  // What a file does not say is not there at all.
  const known: Partial<WorkInput> = Object.assign({}, ...chosen.map((index) => units[index]!.work).reverse());
  const name = units[chosen[0] ?? 0]!.name.split("/").at(-1)!;
  const cover = chosen.find((index) => units[index]!.hasCover);
  return {
    work: {
      title: name.replace(/\.[a-z0-9]{2,8}$/i, "").trim() || name,
      originalTitle: null,
      authors: [],
      language,
      kind: "novel",
      ...usualReading(known.kind ?? "novel"),
      status: "completed",
      synopsis: "",
      genres: [],
      tags: [],
      contentWarnings: [],
      series: null,
      seriesNumber: null,
      year: null,
      ageRating: null,
      ...known,
    },
    cover: cover === undefined ? null : { unit: cover },
  };
}

/** What is sent to the server. `data` is only needed for a new work: the others keep theirs. */
export function planOf(review: Review, units: readonly ImportUnit[], data: ReviewData | null): ImportPlan {
  const { destination, workId, libraryId } = review;
  const place = libraryId === undefined ? {} : { libraryId };
  if (destination === "each") {
    return {
      type: "each",
      ...place,
      units: includedUnits(review, units).map((unit) => {
        const work = review.units[unit] === "replace" ? replaceable(units[unit]!) : undefined;
        return { unit, ...(work ? { replace: work.workId } : {}) };
      }),
    };
  }
  const isNew = destination === "new" || !workId;
  const names = numbered(review.chapters, destination === "add" ? review.next : undefined);
  const chapters = review.chapters.flatMap(({ included, parts, startsWithTitle }, index) => {
    if (!included) return [];
    const [first, ...rest] = parts as [ChapterPart, ...ChapterPart[]];
    const own = startsWithTitle ? partOf(first, (first.from ?? 0) + 1, first.to) : first;
    return [{ title: names[index]!.title, parts: [own, ...rest] }];
  });
  return {
    type: "one",
    ...(isNew && place),
    target: isNew ? { type: "new" } : { type: destination, workId },
    work: isNew ? (data?.work ?? null) : null,
    cover: isNew ? (data?.cover ?? null) : null,
    firstNumber: names.find(({ number }) => number !== null)?.number === 0 ? 0 : 1,
    chapters,
  };
}

/** The marks go in the language of the interface, and the server has its own. */
export function patternFor(text: string, t: TFunction): string | null {
  const mark = (name: string) => new RegExp(`\\{\\s*${name}\\s*\\}`, "giu");
  return (
    text
      .trim()
      .replace(mark(t("import.numberMark")), "{number}")
      .replace(mark(t("import.titleMark")), "{title}") || null
  );
}

export const patternText = (pattern: string, t: TFunction): string =>
  pattern
    .replaceAll("{number}", `{${t("import.numberMark")}}`)
    .replaceAll("{title}", `{${t("import.titleMark")}}`);

/** What systems leave in the folders, which nobody chose to send. */
export const withoutNoise = <T extends { name: string }>(files: readonly T[]): T[] =>
  files.filter(
    ({ name }) =>
      !name.split("/").some((part) => part.startsWith(".") || part === "__MACOSX") &&
      !/(?:^|\/)(?:thumbs\.db|desktop\.ini)$/i.test(name),
  );
