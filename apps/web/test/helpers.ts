import type { ChapterSummary, Reading, WorkSummary } from "@app/api-contract";

export function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, value),
  };
}

const NO_MEDIA = { images: 0, animations: 0, videos: 0, audios: 0 };

/** A work of the catalogue with only what the test is about. */
export const aWork = (id: string, fields: Partial<WorkSummary> = {}): WorkSummary => ({
  id,
  libraryId: "main",
  title: id,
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
  originalTitle: null,
  series: null,
  seriesNumber: null,
  year: null,
  ageRating: null,
  coverAssetId: null,
  rating: null,
  words: 23_000,
  pages: 0,
  chapterCount: 10,
  addedAt: "2026-01-01T00:00:00.000Z",
  available: true,
  written: false,
  state: "pending",
  reading: null,
  next: { id: `${id}-1`, number: "1" },
  media: NO_MEDIA,
  newChapters: [],
  ...fields,
});

export const aReading = (fields: Partial<Reading> = {}): Reading => ({
  chapterId: "c",
  chapterNumber: "1",
  chapterTitle: null,
  chapterProgress: 0.5,
  chapterFinished: false,
  workProgress: 0.5,
  readAt: "2026-01-01T00:00:00.000Z",
  ...fields,
});

export const aChapter = (id: string, fields: Partial<ChapterSummary> = {}): ChapterSummary => ({
  id,
  number: id,
  title: null,
  narrator: null,
  words: 2300,
  pages: 0,
  media: NO_MEDIA,
  addedAt: "2026-01-01T00:00:00.000Z",
  isNew: false,
  progress: 0,
  finished: false,
  ...fields,
});
