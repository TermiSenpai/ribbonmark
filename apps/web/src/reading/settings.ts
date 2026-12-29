import type { ReaderSettings, ReaderSettingsByScope, ReaderSettingsChanges } from "@app/api-contract";
import type { ReadingDirection } from "@app/content";
import type { Typography } from "@app/reader";

/** The size is kept on each device: the same number does not suit a phone and a monitor. */
export type AllSettings = ReaderSettings & { size?: number | undefined };
export type SettingsByScope = Record<string, AllSettings>;
type Own = Exclude<keyof ReaderSettings, keyof Typography | "direction">;
export type EffectiveSettings = Typography & { [Name in Own]-?: NonNullable<ReaderSettings[Name]> } & {
  /** Only if it was chosen: each work has its own. */
  direction?: ReadingDirection;
};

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
  turning: "scroll",
  pageView: "auto",
  coverAlone: true,
  fit: "screen",
  trim: false,
  backdrop: "black",
  brightness: 100,
  contrast: 100,
  greyscale: false,
  stripWidth: 700,
  stripGap: 0,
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

/** Writes a change only in its scope: what has its own keeps it. Without a value, it goes back to the usual one. */
export function changeScope(saved: SettingsByScope, scope: string, change: AllSettings): SettingsByScope {
  const all = Object.entries({ ...saved[scope], ...change });
  return { ...saved, [scope]: Object.fromEntries(all.filter(([, value]) => value !== undefined)) };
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

/** What has to be said to the server to go from some settings to others. The size of the letters goes apart. */
export function settingsChanges(before: AllSettings = {}, after: AllSettings = {}): ReaderSettingsChanges {
  const names = Object.keys({ ...before, ...after }).filter(
    (name) => name !== "size",
  ) as (keyof ReaderSettings)[];
  return Object.fromEntries(
    names.filter((name) => before[name] !== after[name]).map((name) => [name, after[name] ?? null]),
  );
}
