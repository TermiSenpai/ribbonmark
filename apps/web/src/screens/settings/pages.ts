export const settingsPages = [
  "account",
  "appearance",
  "reading",
  "media",
  "notices",
  "accessibility",
  "shortcuts",
  "privacy",
] as const;
export type SettingsPage = (typeof settingsPages)[number];

/** As they go in the menu of a phone. */
export const settingsGroups: SettingsPage[][] = [
  ["appearance", "reading", "media", "notices"],
  ["accessibility", "shortcuts"],
  ["account", "privacy"],
];
