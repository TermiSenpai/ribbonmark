import { queryOptions } from "@tanstack/react-query";
import { api, queryClient } from "./api.ts";

/** How often what the server does is looked at, while it does something. */
const TASK_MS = 1500;
const all = ["admin"] as const;

/** What only whoever administers can ask for. */
export const adminQueries = {
  overview: queryOptions({ queryKey: [...all, "overview"], queryFn: api.admin.getOverview }),
  people: queryOptions({ queryKey: [...all, "people"], queryFn: api.admin.listPeople }),
  invitations: queryOptions({ queryKey: [...all, "invitations"], queryFn: api.admin.listInvitations }),
  libraries: queryOptions({ queryKey: [...all, "libraries"], queryFn: api.admin.listLibraries }),
  tasks: queryOptions({
    queryKey: [...all, "tasks"],
    queryFn: api.admin.listTasks,
    refetchInterval: ({ state }) => (state.data?.some((task) => task.state === "running") ? TASK_MS : false),
  }),
  events: queryOptions({ queryKey: [...all, "events"], queryFn: api.admin.listEvents }),
  settings: queryOptions({ queryKey: [...all, "settings"], queryFn: api.admin.getSettings }),
  backups: queryOptions({ queryKey: [...all, "backups"], queryFn: api.admin.listBackups }),
  network: queryOptions({ queryKey: [...all, "network"], queryFn: api.admin.getNetwork }),
  extensions: queryOptions({ queryKey: [...all, "extensions"], queryFn: api.admin.listExtensions }),
  repositories: queryOptions({ queryKey: [...all, "repositories"], queryFn: api.admin.listRepositories }),
};

export const refreshAdmin = () => queryClient.invalidateQueries({ queryKey: all });
/** Also the ones that everybody uses, for choosing where to put a work. */
export const refreshLibraries = () =>
  Promise.all([refreshAdmin(), queryClient.invalidateQueries({ queryKey: ["libraries"] })]);
/** Extensions, with what is found in the catalogs that they give. */
export const refreshExtensions = () =>
  Promise.all([refreshAdmin(), queryClient.invalidateQueries({ queryKey: ["catalogs"] })]);
/** Folders, with the works that come from them. */
export const refreshFolders = () =>
  queryClient.invalidateQueries({
    predicate: ({ queryKey }) => ["admin", "watched-folders", "works"].includes(String(queryKey[0])),
  });
