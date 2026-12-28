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

/** Which reader draws it: text that flows, text in pages, a vertical strip or pictures of fixed pages. */
export const readingProfiles = ["flow", "paged", "strip", "fixed"] as const;
export type ReadingProfile = (typeof readingProfiles)[number];

export const workStatuses = ["ongoing", "completed", "hiatus", "cancelled"] as const;
export type WorkStatus = (typeof workStatuses)[number];
