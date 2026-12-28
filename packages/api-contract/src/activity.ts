import { z } from "zod";

const isoDate = z.iso.datetime();
/** A day of whoever reads, by the clock of their device: "2026-12-28". */
export const daySchema = z.iso.date();

/** A chapter that was open and being read. It is sent again while it grows. */
export const sessionInputSchema = z.object({
  chapterId: z.string(),
  day: daySchema,
  startedAt: isoDate,
  updatedAt: isoDate,
  /** Time really spent reading. */
  seconds: z.number().int().min(1).max(86_400),
  /** What was gone through by reading, without the jumps. */
  words: z.number().int().min(0).max(10_000_000),
  pages: z.number().int().min(0).max(100_000),
  /** The end of the chapter was reached in it. */
  finished: z.boolean(),
});
export type SessionInput = z.infer<typeof sessionInputSchema>;

export const sessionSchema = sessionInputSchema.extend({
  id: z.string(),
  workId: z.string(),
  workTitle: z.string(),
  workAuthors: z.array(z.string()),
  workKind: z.string(),
  /** Of the whole work: one with a single chapter does not talk about chapters. */
  workChapters: z.number().int(),
  coverAssetId: z.string().nullable(),
  chapterNumber: z.string(),
  chapterTitle: z.string().nullable(),
  /** False when the work is in the trash or the chapter is no longer in it. */
  available: z.boolean(),
});
export type Session = z.infer<typeof sessionSchema>;

/** What was read in one day. */
export const dayTotalSchema = z.object({ day: daySchema, seconds: z.number().int() });
export type DayTotal = z.infer<typeof dayTotalSchema>;

export const finishedWorkSchema = z.object({ workId: z.string(), finishedAt: isoDate });
export type FinishedWork = z.infer<typeof finishedWorkSchema>;

/** By the minute. In a session under this there was something else, such as a long video: it says nothing of the speed. */
export const SLOWEST_READING = { words: 60, pages: 0.2 };

/** Null until enough has been read to tell. */
export const readingSpeedSchema = z.object({
  wordsPerMinute: z.number().nullable(),
  pagesPerMinute: z.number().nullable(),
});
export type ReadingSpeed = z.infer<typeof readingSpeedSchema>;

/** Both ends are included. Without them, everything. */
export const activityRangeSchema = z.object({
  from: daySchema.optional(),
  to: daySchema.optional(),
  workId: z.string().optional(),
});
export type ActivityRange = z.infer<typeof activityRangeSchema>;

export const activityOverviewSchema = z.object({
  days: z.array(dayTotalSchema),
  finished: z.array(finishedWorkSchema),
  speed: readingSpeedSchema,
});
export type ActivityOverview = z.infer<typeof activityOverviewSchema>;

export const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5).nullable(),
  text: z.string().trim().max(10_000),
});
export type Review = z.infer<typeof reviewSchema>;

/** An earlier time that a work was read. */
export const pastReadingSchema = z.object({
  id: z.string(),
  startedAt: isoDate,
  /** Null when it was started again before its end. */
  finishedAt: isoDate.nullable(),
});
export type PastReading = z.infer<typeof pastReadingSchema>;
