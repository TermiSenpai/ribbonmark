/** What kind of work it is. Only a label: how it is read depends on its reading profile. */
export const workKinds = [
  "novel",
  "light-novel",
  "short-story",
  "manga",
  "comic",
  "webtoon",
  "artbook",
  "magazine",
  "other",
] as const;
export type WorkKind = (typeof workKinds)[number];

/** Which reader draws it: text that flows, pages of pictures, a vertical strip or pages with a fixed layout. */
export const readingProfiles = ["flow", "paged", "strip", "fixed"] as const;
export type ReadingProfile = (typeof readingProfiles)[number];

/** Which side the next page comes from. */
export const readingDirections = ["ltr", "rtl"] as const;
export type ReadingDirection = (typeof readingDirections)[number];

const paged: readonly WorkKind[] = ["manga", "comic", "artbook", "magazine"];

/** How a kind of work is usually read, for when nobody says it. */
export const usualReading = (
  kind: WorkKind,
): { readingProfile: ReadingProfile; readingDirection: ReadingDirection } => ({
  readingProfile: paged.includes(kind) ? "paged" : kind === "webtoon" ? "strip" : "flow",
  readingDirection: kind === "manga" ? "rtl" : "ltr",
});

export const workStatuses = ["ongoing", "completed", "hiatus", "cancelled"] as const;
export type WorkStatus = (typeof workStatuses)[number];
