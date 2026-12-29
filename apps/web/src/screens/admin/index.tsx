import type { ComponentType } from "react";
import { BackupsPage } from "./backups.tsx";
import { DevicesPage } from "./devices.tsx";
import { FoldersPage } from "./folders.tsx";
import { LibrariesPage } from "./libraries.tsx";
import { LogPage } from "./log.tsx";
import type { AdminPage } from "./pages.ts";
import { PeoplePage } from "./people.tsx";
import { SummaryPage } from "./summary.tsx";
import { TasksPage } from "./tasks.tsx";

const pages: Record<AdminPage, ComponentType> = {
  summary: SummaryPage,
  people: PeoplePage,
  libraries: LibrariesPage,
  folders: FoldersPage,
  tasks: TasksPage,
  backups: BackupsPage,
  devices: DevicesPage,
  log: LogPage,
};

export function AdminScreen({ page = "summary" }: { page?: AdminPage | undefined }) {
  const Page = pages[page];
  return <Page />;
}
