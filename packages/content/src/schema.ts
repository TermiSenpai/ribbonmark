import { z } from "zod";
import { readingProfiles } from "./work-fields.ts";

/** Version written into every stored document. Bump it together with a migration. */
export const CONTENT_VERSION = 1;

export const markSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("bold") }),
  z.object({ type: z.literal("italic") }),
  z.object({ type: z.literal("underline") }),
  z.object({ type: z.literal("strike") }),
  z.object({ type: z.literal("superscript") }),
  z.object({ type: z.literal("code") }),
  z.object({ type: z.literal("language"), lang: z.string() }),
  z.object({ type: z.literal("link"), href: z.string() }),
]);
export type Mark = z.infer<typeof markSchema>;

export const inlineSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string(), marks: z.array(markSchema).optional() }),
  z.object({ type: z.literal("break") }),
  z.object({ type: z.literal("footnoteRef"), footnoteId: z.string() }),
]);
export type Inline = z.infer<typeof inlineSchema>;

const id = z.string().min(1);
const inlines = z.array(inlineSchema);

/** How wide a figure is drawn. `plate` takes the whole screen, on its own page in paged mode. */
export const placementSchema = z.enum(["column", "wide", "plate"]);
export type Placement = z.infer<typeof placementSchema>;

const mediaFields = {
  /** Id of a stored asset, or a path relative to the work while it is being imported. */
  src: z.string().min(1),
  alt: z.string(),
  caption: z.string().optional(),
  credit: z.string().optional(),
  placement: placementSchema.optional(),
  spoiler: z.boolean().optional(),
};

export const mediaSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("image"),
    ...mediaFields,
    width: z.number().int().positive().optional(),
    height: z.number().int().positive().optional(),
    animated: z.boolean().optional(),
    /** What is written in it, such as the page of a book. It can be searched, and it is read aloud. */
    text: z.string().optional(),
  }),
  z.object({
    kind: z.literal("video"),
    ...mediaFields,
    poster: z.string().optional(),
    captions: z.string().optional(),
    width: z.number().int().positive().optional(),
    height: z.number().int().positive().optional(),
  }),
  z.object({ kind: z.literal("audio"), ...mediaFields }),
]);
export type Media = z.infer<typeof mediaSchema>;

export const calloutKinds = ["letter", "chat", "system", "author-note", "spoiler", "details"] as const;
export type CalloutKind = (typeof calloutKinds)[number];

export type Block =
  | { id: string; type: "paragraph"; content: Inline[] }
  | { id: string; type: "heading"; level: 2 | 3 | 4; content: Inline[] }
  | { id: string; type: "verse"; content: Inline[] }
  | { id: string; type: "code"; text: string; language?: string | undefined }
  | { id: string; type: "sceneBreak" }
  | { id: string; type: "list"; ordered: boolean; start?: number | undefined; items: Block[][] }
  | { id: string; type: "quote"; blocks: Block[] }
  | { id: string; type: "callout"; kind: CalloutKind; title?: string | undefined; blocks: Block[] }
  | { id: string; type: "table"; header: Inline[][]; rows: Inline[][][] }
  | { id: string; type: "media"; media: Media }
  | { id: string; type: "gallery"; items: Media[] }
  /** Written by a newer version of the app. Kept as is and never dropped. */
  | { id: string; type: "unknown"; originalType: string; raw: unknown };

const knownBlockSchema: z.ZodType<Block> = z.lazy(() =>
  z.discriminatedUnion("type", [
    z.object({ id, type: z.literal("paragraph"), content: inlines }),
    z.object({
      id,
      type: z.literal("heading"),
      level: z.union([z.literal(2), z.literal(3), z.literal(4)]),
      content: inlines,
    }),
    z.object({ id, type: z.literal("verse"), content: inlines }),
    z.object({ id, type: z.literal("code"), text: z.string(), language: z.string().optional() }),
    z.object({ id, type: z.literal("sceneBreak") }),
    z.object({
      id,
      type: z.literal("list"),
      ordered: z.boolean(),
      start: z.number().int().optional(),
      items: z.array(z.array(blockSchema)),
    }),
    z.object({ id, type: z.literal("quote"), blocks: z.array(blockSchema) }),
    z.object({
      id,
      type: z.literal("callout"),
      kind: z.enum(calloutKinds),
      title: z.string().optional(),
      blocks: z.array(blockSchema),
    }),
    z.object({
      id,
      type: z.literal("table"),
      header: z.array(inlines),
      rows: z.array(z.array(inlines)),
    }),
    z.object({ id, type: z.literal("media"), media: mediaSchema }),
    z.object({ id, type: z.literal("gallery"), items: z.array(mediaSchema) }),
    z.object({ id, type: z.literal("unknown"), originalType: z.string(), raw: z.unknown() }),
  ]),
) as z.ZodType<Block>;

const KNOWN_TYPES = new Set<string>([
  "paragraph",
  "heading",
  "verse",
  "code",
  "sceneBreak",
  "list",
  "quote",
  "callout",
  "table",
  "media",
  "gallery",
  "unknown",
]);

/** Accepts blocks of types this version does not know, wrapping them instead of failing. */
export const blockSchema: z.ZodType<Block> = z.preprocess((value) => {
  if (typeof value !== "object" || value === null) return value;
  const { type, id: blockId } = value as { type?: unknown; id?: unknown };
  if (typeof type !== "string" || KNOWN_TYPES.has(type)) return value;
  return { id: blockId, type: "unknown", originalType: type, raw: value };
}, knownBlockSchema) as z.ZodType<Block>;

export const footnoteSchema = z.object({ id, blocks: z.array(blockSchema) });
export type Footnote = z.infer<typeof footnoteSchema>;

export const documentSchema = z.object({
  version: z.literal(CONTENT_VERSION),
  blocks: z.array(blockSchema),
  footnotes: z.array(footnoteSchema),
  /** Only when the chapter is not read as the rest of its work. */
  readingProfile: z.enum(readingProfiles).optional(),
});
export type ContentDocument = z.infer<typeof documentSchema>;
