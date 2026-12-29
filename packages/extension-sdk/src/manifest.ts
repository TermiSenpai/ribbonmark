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
  hosts: z.array(host).max(20).default([]),
  settings: z
    .array(settingSchema)
    .max(20)
    .refine((all) => new Set(all.map(({ key }) => key)).size === all.length)
    .default([]),
});
export type Manifest = z.infer<typeof manifestSchema>;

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
      manifestSchema.pick({ id: true, name: true, version: true, description: true, hosts: true }).extend({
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
