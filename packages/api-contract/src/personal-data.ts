import { anchorSchema, locatorSchema } from "@app/content";
import { z } from "zod";
import { reviewSchema, sessionInputSchema } from "./activity.ts";
import {
  annotationFields,
  listInputSchema,
  manualStateSchema,
  preferencesSchema,
  readerSettingsByScopeSchema,
} from "./schemas.ts";

const isoDate = z.iso.datetime();
const id = z.string().min(1).max(200);

const placeSchema = z.object({
  locator: locatorSchema,
  readAt: isoDate,
  finishedAt: isoDate.nullable(),
});

const chapterDataSchema = z.object({
  id,
  number: z.string(),
  title: z.string().nullable(),
  place: placeSchema.optional(),
  annotations: z
    .array(annotationFields.omit({ chapterId: true }).extend({ id: z.uuid(), anchor: anchorSchema }))
    .optional(),
  sessions: z.array(sessionInputSchema.omit({ chapterId: true }).extend({ id: z.uuid() })).optional(),
});
export type ChapterData = z.infer<typeof chapterDataSchema>;

const workDataSchema = z.object({
  id,
  title: z.string(),
  authors: z.array(z.string()),
  state: z.object({ state: manualStateSchema, updatedAt: isoDate }).optional(),
  review: reviewSchema.extend({ updatedAt: isoDate }).optional(),
  /** Earlier times that it was read. */
  readings: z
    .array(
      z.object({
        id,
        startedAt: isoDate,
        finishedAt: isoDate.nullable(),
        endedAt: isoDate,
        places: z.array(placeSchema.extend({ chapterId: id })),
      }),
    )
    .optional(),
  /** Also the ones without anything of their own that another part of the file names. */
  chapters: z.array(chapterDataSchema),
});
export type WorkData = z.infer<typeof workDataSchema>;

/** Everything that is of whoever reads and not of the works, to take it to another installation. */
export const personalDataSchema = z.object({
  format: z.literal("personal-data"),
  version: z.literal(1),
  exportedAt: isoDate,
  preferences: preferencesSchema,
  readerSettings: readerSettingsByScopeSchema,
  lists: z.array(listInputSchema.extend({ id: z.uuid(), createdAt: isoDate, workIds: z.array(id) })),
  works: z.array(workDataSchema),
});
export type PersonalData = z.infer<typeof personalDataSchema>;

export const personalDataResultSchema = z.object({
  /** Works of the file that are here. */
  works: z.number().int(),
  /** Titles of the ones that are not. */
  missing: z.array(z.string()),
});
export type PersonalDataResult = z.infer<typeof personalDataResultSchema>;
