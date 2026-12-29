import { z } from "zod";

/** Names that an extension gives to its things. The server only gives them back. */
const key = z.string().min(1).max(2000);
const text = (length: number) => z.string().transform((value) => value.trim().slice(0, length));
const title = text(300).refine((value) => value !== "");
const address = z
  .string()
  .max(4000)
  .refine((value) => /^https?:$/.test(URL.parse(value)?.protocol ?? ""));
/** One that cannot be used is like not having it. */
const maybeAddress = address
  .nullish()
  .catch(null)
  .transform((value) => value ?? null);

const card = {
  id: key,
  title,
  authors: z.array(text(200)).max(50).default([]),
  cover: maybeAddress,
  /** What tells it from the others: its format, its last chapter. */
  text: text(200).default(""),
};
export const cardSchema = z.object(card);

/** What `browse` and `search` give. */
export const pageSchema = z.object({
  sections: z
    .array(z.object({ id: key, title, text: text(200).default("") }))
    .max(500)
    .default([]),
  works: z.array(cardSchema).max(500).default([]),
  /** What to ask with to go on. */
  next: key.nullish().transform((value) => value ?? null),
});

/** What `getWork` gives. With files, they are what is imported; without them, its chapters. */
export const workSchema = z.object({
  ...card,
  synopsis: text(5000).default(""),
  language: z
    .string()
    .regex(/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i)
    .nullish()
    .catch(null)
    .transform((value) => value?.toLowerCase().split("-")[0] ?? null),
  kind: z
    .enum([
      "novel",
      "light-novel",
      "short-story",
      "manga",
      "comic",
      "webtoon",
      "artbook",
      "magazine",
      "other",
    ])
    .nullish()
    .catch(null)
    .transform((value) => value ?? null),
  status: z
    .enum(["ongoing", "completed", "hiatus", "cancelled"])
    .nullish()
    .catch(null)
    .transform((value) => value ?? null),
  tags: z.array(text(60)).max(50).default([]),
  files: z
    .array(
      z.object({
        url: address,
        /** With its ending, like `book.epub`. */
        name: text(200).refine((value) => value !== ""),
        size: z
          .number()
          .int()
          .nonnegative()
          .nullish()
          .transform((value) => value ?? null),
      }),
    )
    .max(50)
    .default([]),
});

/** What `listChapters` gives, in the order in which they are read. */
export const chapterListSchema = z.array(z.object({ id: key, title: text(300).default("") })).max(20_000);

/** What `getChapter` gives: a text with its pictures, or only pictures. */
export const chapterSchema = z.union([
  z.object({
    html: z.string(),
    /** What the addresses of its pictures start from. */
    baseUrl: address.optional(),
    /** Its pictures, videos and audios. The server takes them out of the text, whatever is written here. */
    media: z.array(address).max(2000).default([]),
    /** The one that opens the text, also found by the server. */
    heading: z.string().nullable().default(null),
  }),
  z.object({ pages: z.array(address).min(1).max(1000) }),
]);

/**
 * What `getAccess` gives: what has to go with the address of a file or of a picture, for the places that ask
 * for a name or a key. The server asks for them by itself.
 */
export const accessSchema = z.object({
  headers: z.record(z.string(), z.string()).default({}),
  auth: z.object({ user: z.string(), password: z.string() }).optional(),
});

export type SourceCard = z.infer<typeof cardSchema>;
export type SourcePage = z.infer<typeof pageSchema>;
export type SourceWork = z.infer<typeof workSchema>;
export type SourceChapter = z.infer<typeof chapterSchema>;

/** Every function that an extension can export, with what it receives and what it has to give. */
export const functions = {
  browse: pageSchema,
  search: pageSchema,
  getWork: workSchema,
  listChapters: chapterListSchema,
  getChapter: chapterSchema,
  getAccess: accessSchema,
} as const;
export type FunctionName = keyof typeof functions;
export const functionNames = Object.keys(functions) as FunctionName[];
export type Asked = {
  browse: { path: string | null; next: string | null };
  search: { text: string; next: string | null };
  getWork: { work: string };
  listChapters: { work: string };
  getChapter: { work: string; chapter: string };
  getAccess: { url: string };
};
export type Given = { [Name in FunctionName]: z.infer<(typeof functions)[Name]> };
