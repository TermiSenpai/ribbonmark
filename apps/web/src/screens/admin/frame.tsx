import type { AdminOverview } from "@app/api-contract";
import { type Back, Notice, PageHeader, SettingsLayout, Stats } from "@app/ui";
import { Link } from "@tanstack/react-router";
import {
  Blocks,
  DatabaseBackup,
  FolderSync,
  LayoutDashboard,
  LibraryBig,
  ListChecks,
  MonitorSmartphone,
  ScrollText,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { sizeText } from "../../connectors/files.ts";
import { useMedia } from "../../library/use-media.ts";
import styles from "../screens.module.css";
import sections from "../sections.module.css";
import { type AdminPage, adminPages } from "./pages.ts";

const PHONE = "(width < 45rem)";
export const useIsPhone = () => useMedia(PHONE);

export const adminIcons: Record<AdminPage, ReactNode> = {
  summary: <LayoutDashboard size="1.25rem" aria-hidden />,
  people: <Users size="1.25rem" aria-hidden />,
  libraries: <LibraryBig size="1.25rem" aria-hidden />,
  folders: <FolderSync size="1.25rem" aria-hidden />,
  extensions: <Blocks size="1.25rem" aria-hidden />,
  tasks: <ListChecks size="1.25rem" aria-hidden />,
  backups: <DatabaseBackup size="1.25rem" aria-hidden />,
  devices: <MonitorSmartphone size="1.25rem" aria-hidden />,
  log: <ScrollText size="1.25rem" aria-hidden />,
};

/** The parts of the administration beside the open one. On a phone each one is a page with its way back. */
export function AdminFrame({
  page,
  title,
  back,
  text,
  problem,
  actions,
  children,
}: {
  page: AdminPage;
  /** Of something inside the page, on a phone, with the way back to it. */
  title?: string | undefined;
  back?: Back | undefined;
  text?: ReactNode;
  /** Why the last thing that was asked could not be done. */
  problem?: string | undefined;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const isPhone = useIsPhone();
  return (
    <div className={styles.page}>
      <PageHeader
        title={title ?? (page === "summary" ? t("admin.title") : t(`admin.pages.${page}`))}
        text={text}
        actions={actions}
        hasMainAction={page !== "log" && page !== "extensions"}
        {...(isPhone && { back: back ?? { label: t("admin.back"), link: <Link to="/admin" /> } })}
      />
      <SettingsLayout
        wide
        label={t("admin.label")}
        links={adminPages.map((id) => ({
          id,
          label: t(`admin.pages.${id}`),
          icon: adminIcons[id],
          link: id === "summary" ? <Link to="/admin" /> : <Link to="/admin/$page" params={{ page: id }} />,
          active: id === page,
        }))}
      >
        <div className={sections.sections}>
          <div role="alert">{problem && <Notice tone="warning">{problem}</Notice>}</div>
          {children}
        </div>
      </SettingsLayout>
    </div>
  );
}

/** What there is in the server, in a few numbers. */
export function OverviewStats({ overview, lastBackup }: { overview: AdminOverview; lastBackup?: string }) {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(i18n.language);
  const { works, people, disk } = overview;
  return (
    <Stats
      items={[
        { id: "works", value: number.format(works), label: t("admin.works", { count: works }) },
        { id: "people", value: number.format(people), label: t("admin.people", { count: people }) },
        ...(lastBackup === undefined
          ? []
          : [
              {
                id: "disk",
                value: sizeText(disk.used, i18n.language),
                label: t("admin.disk", { free: sizeText(disk.free, i18n.language) }),
              },
              { id: "backup", value: lastBackup, label: t("admin.lastBackup") },
            ]),
      ]}
    />
  );
}
