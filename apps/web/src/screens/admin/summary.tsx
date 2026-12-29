import { formatTimeAgo } from "@app/i18n";
import { ListRows, MoreLink, NavGroup, Notice, PageHeader, Panel } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { FolderSync, FolderX } from "lucide-react";
import { useTranslation } from "react-i18next";
import { adminQueries } from "../../admin-queries.ts";
import { queries } from "../../api.ts";
import { capitalize } from "../../connectors/activity.ts";
import { momentText, taskText } from "../../connectors/admin.ts";
import screens from "../screens.module.css";
import styles from "./admin.module.css";
import { BackupButton } from "./backups.tsx";
import { FolderBadge, useFolderDetail } from "./folders.tsx";
import { AdminFrame, adminIcons, OverviewStats, useIsPhone } from "./frame.tsx";
import { type AdminPage, adminGroups } from "./pages.ts";
import { TaskRows } from "./tasks.tsx";

export function SummaryPage() {
  return useIsPhone() ? <PhoneMenu /> : <Summary />;
}

function Summary() {
  const { t, i18n } = useTranslation();
  const { data: overview } = useQuery(adminQueries.overview);
  const { data: tasks } = useQuery(adminQueries.tasks);
  const { data: folders } = useQuery(queries.watchedFolders);
  const detailOf = useFolderDetail();
  return (
    <AdminFrame
      page="summary"
      text={
        overview &&
        t("admin.running", {
          when: momentText(new Date(overview.startedAt), i18n.language, t).toLocaleLowerCase(i18n.language),
        })
      }
      actions={<BackupButton />}
    >
      {overview && (
        <OverviewStats
          overview={overview}
          lastBackup={
            overview.lastBackupAt
              ? capitalize(formatTimeAgo(new Date(overview.lastBackupAt), i18n.language, t))
              : t("admin.noBackup")
          }
        />
      )}
      <div className={styles.pair}>
        <Panel title={t("admin.pages.tasks")} action={<SeeAll page="tasks" />}>
          {tasks?.length === 0 ? <p>{t("tasks.notYet")}</p> : <TaskRows tasks={tasks ?? []} />}
        </Panel>
        <Panel title={t("admin.pages.folders")} action={<SeeAll page="folders" />}>
          {folders?.length === 0 ? (
            <p>{t("folders.empty")}</p>
          ) : (
            <ListRows
              rows={(folders ?? []).slice(0, 5).map((folder) => ({
                id: folder.id,
                icon: folder.available ? (
                  <FolderSync size="1.25rem" aria-hidden />
                ) : (
                  <FolderX size="1.25rem" aria-hidden />
                ),
                title: folder.path,
                detail: detailOf(folder),
                aside: <FolderBadge folder={folder} />,
              }))}
            />
          )}
        </Panel>
      </div>
    </AdminFrame>
  );
}

function SeeAll({ page }: { page: AdminPage }) {
  const { t } = useTranslation();
  return <MoreLink link={<Link to="/admin/$page" params={{ page }} />}>{t("admin.seeAll")}</MoreLink>;
}

/** On a phone, how it all goes and the way to each part. */
function PhoneMenu() {
  const { t, i18n } = useTranslation();
  const { data: overview } = useQuery(adminQueries.overview);
  const { data: tasks } = useQuery(adminQueries.tasks);
  const { data: people } = useQuery(adminQueries.people);
  const { data: libraries } = useQuery(adminQueries.libraries);
  const { data: folders } = useQuery(queries.watchedFolders);
  const failed = tasks?.filter(({ state }) => state === "failed") ?? [];
  const asides: Partial<Record<AdminPage, string | undefined>> = {
    people: people && String(people.length),
    libraries: libraries && String(libraries.length),
    folders: folders && String(folders.length),
    backups: overview?.lastBackupAt
      ? formatTimeAgo(new Date(overview.lastBackupAt), i18n.language, t)
      : undefined,
  };
  return (
    <div className={screens.more}>
      <PageHeader title={t("admin.title")} back={{ label: t("nav.back"), link: <Link to="/more" /> }} />
      {overview && <OverviewStats overview={overview} />}
      {failed.map((task) => (
        <Notice key={task.kind} tone="warning">
          {t(`tasks.${task.kind}`)}: {taskText(task, i18n.language, t)}
        </Notice>
      ))}
      {adminGroups.map((group) => (
        <NavGroup
          key={group.join()}
          items={group.map((id) => ({
            id,
            label: t(`admin.pages.${id}`),
            icon: adminIcons[id],
            aside: asides[id],
            link: <Link to="/admin/$page" params={{ page: id }} />,
          }))}
        />
      ))}
    </div>
  );
}
