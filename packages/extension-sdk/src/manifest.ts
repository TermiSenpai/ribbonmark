import { z } from "zod";
import { ExtensionFailure } from "./failure.ts";
import { type FunctionName, functionNames } from "./results.ts";

/** The version of this contract. One that asks for another is not installed. */
export const API_VERSION = 1;

const short = z.string().trim().min(1).max(80);
const line = z.string().trim().max(300);
/** `example.org`, or `*.example.org` for everything under it. Never an address of a network. */
const host = z
  .string()
  .max(253)
  .regex(/^(?:\*\.)?(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/);

const base = { key: z.string().regex(/^[a-z][a-zA-Z0-9]{0,39}$/), label: short, help: line.optional() };
export const settingSchema = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("text") }),
  z.object({ ...base, type: z.literal("password") }),
  /** Whoever administers writes it, and the extension can talk with it, also inside the home network. */
  z.object({ ...base, type: z.literal("address"), required: z.boolean().optional() }),
  z.object({ ...base, type: z.literal("switch") }),
  z.object({
    ...base,
    type: z.literal("choice"),
    options: z
      .array(z.object({ value: short, label: short }))
      .min(1)
      .max(50),
  }),
]);
export type Setting = z.infer<typeof settingSchema>;
export type SettingValues = Record<string, string | boolean>;

const languageCode = z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/);
/** What an extension says of itself, in another language. What it lacks stays as it was. */
const translationSchema = z
  .object({
    name: short,
    description: line,
    /** By the key of each one. */
    settings: z.record(
      z.string(),
      z.object({ label: short, help: line, options: z.record(z.string(), short) }).partial(),
    ),
  })
  .partial();

export const manifestSchema = z.object({
  /** Like `org.example.library`. It is the same in all its versions. */
  id: z
    .string()
    .max(100)
    .regex(/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/),
  name: short,
  version: z.string().regex(/^\d{1,6}\.\d{1,6}\.\d{1,6}$/),
  api: z.literal(API_VERSION),
  description: line.default(""),
  /** The one that it is written in. */
  language: languageCode.default("en"),
  translations: z.record(languageCode, translationSchema).default({}),
  hosts: z.array(host).max(20).default([]),
  settings: z
    .array(settingSchema)
    .max(20)
    .refine((all) => new Set(all.map(({ key }) => key)).size === all.length)
    .default([]),
});
export type Manifest = z.infer<typeof manifestSchema>;

type Spoken = Pick<Manifest, "name" | "description" | "language" | "translations"> &
  Partial<Pick<Manifest, "settings">>;

/** Its texts in the first language that it knows of the ones accepted, as browsers say them, or in English. */
export function speaking<T extends Spoken>(manifest: T, accepted: string | undefined): T {
  const base = (code: string) => code.toLowerCase().split("-")[0]!;
  const known = Object.keys(manifest.translations);
  const find = (code: string) =>
    known.find((one) => one.toLowerCase() === code.toLowerCase()) ??
    (base(manifest.language) === base(code)
      ? manifest.language
      : known.find((one) => base(one) === base(code)));
  const wanted = (accepted ?? "").split(",").map((part) => part.split(";")[0]!.trim());
  const code = wanted.map(find).find((one) => one !== undefined) ?? find("en");
  const texts = code === undefined ? undefined : manifest.translations[code];
  if (!texts) return manifest;
  const { name = manifest.name, description = manifest.description, settings = {} } = texts;
  return {
    ...manifest,
    name,
    description,
    ...(manifest.settings && {
      settings: manifest.settings.map((setting) => {
        const { label = setting.label, help = setting.help, options = {} } = settings[setting.key] ?? {};
        return {
          ...setting,
          label,
          ...(help !== undefined && { help }),
          ...(setting.type === "choice" && {
            options: setting.options.map((one) => ({ ...one, label: options[one.value] ?? one.label })),
          }),
        };
      }),
    }),
  };
}

/** What an extension says of itself, and what it can do. */
export type Description = { manifest: Manifest; functions: FunctionName[] };

export function readDescription(found: unknown): Description {
  const { manifest, functions } = found as { manifest: unknown; functions: string[] };
  const { data, error } = manifestSchema.safeParse(manifest);
  if (!data) {
    const [issue] = error.issues;
    throw new ExtensionFailure(
      "extension.invalid",
      `${["manifest", ...(issue?.path ?? [])].join(".")}: ${issue?.message}`,
    );
  }
  const has = (name: FunctionName) => functions.includes(name);
  const missing = !has("getWork")
    ? "getWork"
    : !has("browse") && !has("search")
      ? "browse"
      : has("listChapters") !== has("getChapter")
        ? "listChapters, getChapter"
        : null;
  if (missing) throw new ExtensionFailure("extension.invalid", `${missing}: missing`);
  return { manifest: data, functions: functionNames.filter(has) };
}

/** The list that a repository publishes. */
export const repositorySchema = z.object({
  name: short,
  extensions: z
    .array(
      manifestSchema
        .pick({ id: true, name: true, version: true, description: true, hosts: true })
        .extend(manifestSchema.pick({ language: true, translations: true }).shape)
        .extend({
          /** Of its file, complete or from the list. */
          url: z.string().min(1).max(2000),
          /** Of the bytes of the file, so that nobody changes it on the way. */
          sha256: z.string().regex(/^[0-9a-f]{64}$/),
        }),
    )
    .max(500),
});
export type Repository = z.infer<typeof repositorySchema>;

/** Above zero when the first one is newer. */
export function compareVersions(one: string, other: string): number {
  const [a, b] = [one, other].map((version) => version.split(".").map(Number)) as [number[], number[]];
  const index = a.findIndex((part, position) => part !== b[position]);
  return index === -1 ? 0 : a[index]! - b[index]!;
}
