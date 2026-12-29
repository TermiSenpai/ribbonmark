export const adminPages = [
  "summary",
  "people",
  "libraries",
  "folders",
  "extensions",
  "tasks",
  "backups",
  "devices",
  "log",
] as const;
export type AdminPage = (typeof adminPages)[number];

/** As they go in the menu of a phone, where the summary is above them. */
export const adminGroups: AdminPage[][] = [
  ["people", "libraries", "folders", "extensions", "devices"],
  ["tasks", "backups", "log"],
];
