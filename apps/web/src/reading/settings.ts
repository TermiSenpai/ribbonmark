import type { ReaderSettings, ReaderSettingsByScope } from "@app/api-contract";
import type { Typography } from "@app/reader";

/** The size is kept on each device: the same number does not suit a phone and a monitor. */
export type AllSettings = ReaderSettings & { size?: number | undefined };
export type SettingsByScope = Record<string, AllSettings>;
export type EffectiveSettings = Typography & { theme: NonNullable<ReaderSettings["theme"]> };

export type ScopeName = "all" | "kind" | "work";
type Scopes = Record<ScopeName, string>;
const BROAD_TO_NARROW: ScopeName[] = ["all", "kind", "work"];

export const defaults: EffectiveSettings = {
  theme: "auto",
  font: "read",
  size: 19,
  measure: 66,
  lineHeight: 1.6,
  paragraphs: "spaced",
};

export const scopesOf = (work: { id: string; kind: string }): Scopes => ({
  all: "all",
  kind: `kind:${work.kind}`,
  work: `work:${work.id}`,
});

export function effectiveSettings(
  saved: SettingsByScope | ReaderSettingsByScope,
  scopes: Scopes,
): EffectiveSettings {
  return Object.assign({}, defaults, ...BROAD_TO_NARROW.map((name) => saved[scopes[name]]));
}

/** Writes a change in a scope and removes it from the narrower ones, which would hide it. */
export function applyChange(
  saved: SettingsByScope,
  scopes: Scopes,
  scope: ScopeName,
  change: AllSettings,
): SettingsByScope {
  const result = { ...saved, [scopes[scope]]: { ...saved[scopes[scope]], ...change } };
  for (const name of BROAD_TO_NARROW.slice(BROAD_TO_NARROW.indexOf(scope) + 1)) {
    const kept = Object.entries(saved[scopes[name]] ?? {}).filter(([key]) => !(key in change));
    result[scopes[name]] = Object.fromEntries(kept);
  }
  return result;
}
