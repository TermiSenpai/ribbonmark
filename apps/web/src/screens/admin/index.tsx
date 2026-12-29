import type { ComponentType } from "react";
import { BackupsPage } from "./backups.tsx";
import { DevicesPage } from "./devices.tsx";
import { ExtensionsPage } from "./extensions.tsx";
import { FoldersPage } from "./folders.tsx";
import { LibrariesPage } from "./libraries.tsx";
import { LogPage } from "./log.tsx";
import type { AdminPage } from "./pages.ts";
import { PeoplePage } from "./people.tsx";
import { SummaryPage } from "./summary.tsx";
import { TasksPage } from "./tasks.tsx";

const pages: Record<AdminPage, ComponentType<{ open?: string | undefined }>> = {
  summary: SummaryPage,
  people: PeoplePage,
  libraries: LibrariesPage,
  folders: FoldersPage,
  extensions: ExtensionsPage,
  tasks: TasksPage,
  backups: BackupsPage,
  devices: DevicesPage,
  log: LogPage,
};

export function AdminScreen({
  page = "summary",
  open,
}: {
  page?: AdminPage | undefined;
  open?: string | undefined;
}) {
  const Page = pages[page];
  return <Page open={open} />;
}
