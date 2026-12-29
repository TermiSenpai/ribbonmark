import { folderIntervals, type ServerSettings, type WatchedFolder } from "@app/api-contract";
import {
  Badge,
  ButtonLink,
  EmptyState,
  IconButton,
  iconButtonClass,
  ListRows,
  Menu,
  Panel,
  SelectField,
  SettingRow,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BookOpen, Ellipsis, FolderSync, FolderX, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../../account/form-dialog.tsx";
import { useAttempt } from "../../account/use-attempt.ts";
import { adminQueries, refreshFolders } from "../../admin-queries.ts";
import { api, queries, queryClient } from "../../api.ts";
import { libraryName } from "../../connectors/admin.ts";
import { AdminFrame } from "./frame.tsx";

export function FoldersPage() {
  const { t } = useTranslation();
  const { data: folders } = useQuery(queries.watchedFolders);
  const { data: settings } = useQuery(adminQueries.settings);
  const { attempt, problem, isBusy } = useAttempt();
  const [stopping, setStopping] = useState<WatchedFolder | null>(null);
  const detailOf = useFolderDetail();
  const add = (
    <ButtonLink variant="primary" link={<Link to="/create/folder" />}>
      <Plus size="1.125rem" aria-hidden />
      {t("folders.add")}
    </ButtonLink>
  );
  const change = (changes: Partial<ServerSettings>) =>
    attempt(async () =>
      queryClient.setQueryData(adminQueries.settings.queryKey, await api.admin.saveSettings(changes)),
    );

  return (
    <AdminFrame
      page="folders"
      text={t("folders.text")}
      problem={problem}
      actions={folders && folders.length > 0 && add}
    >
      {folders?.length === 0 && (
        <EmptyState
          icon={<FolderSync size="2rem" aria-hidden />}
          title={t("folders.empty")}
          text={t("folders.emptyText")}
          action={add}
        />
      )}
      {folders && folders.length > 0 && (
        <ListRows
          rows={folders.map((folder) => ({
            id: folder.id,
            icon: folder.available ? (
              <FolderSync size="1.25rem" aria-hidden />
            ) : (
              <FolderX size="1.25rem" aria-hidden />
            ),
            title: folder.path,
            detail: detailOf(folder),
            aside: (
              <>
                <FolderBadge folder={folder} />
                <Menu
                  label={t("folders.menu", { path: folder.path })}
                  className={iconButtonClass()}
                  items={
                    folder.title === null
                      ? [
                          {
                            id: "stop",
                            label: t("folder.stop"),
                            icon: <Trash2 size="1.125rem" aria-hidden />,
                            onSelect: () => setStopping(folder),
                          },
                        ]
                      : [
                          {
                            id: "see",
                            label: t("folders.see"),
                            icon: <BookOpen size="1.125rem" aria-hidden />,
                            link: <Link to="/works/$workId" params={{ workId: folder.id }} />,
                          },
                        ]
                  }
                >
                  <Ellipsis size="1.25rem" aria-hidden />
                </Menu>
              </>
            ),
          }))}
        />
      )}
      {settings && (
        <Panel
          title={t("folders.how")}
          action={
            <IconButton
              label={t("folders.checkNow")}
              disabled={isBusy}
              onClick={() =>
                void attempt(async () => {
                  await api.admin.runTask("folders");
                  await refreshFolders();
                })
              }
            >
              <RefreshCw size="1.25rem" aria-hidden />
            </IconButton>
          }
        >
          <SettingRow label={t("folders.check")} text={t("folders.checkText")}>
            <SelectField
              hideLabel
              label={t("folders.check")}
              value={String(settings.checkFoldersEvery)}
              options={folderIntervals.map((minutes) => ({
                value: String(minutes),
                label: t(`folders.every.${minutes}`),
              }))}
              onChange={(value) => {
                const every = folderIntervals.find((minutes) => String(minutes) === value);
                if (every !== undefined) void change({ checkFoldersEvery: every });
              }}
            />
          </SettingRow>
        </Panel>
      )}
      {stopping && (
        <FormDialog
          title={t("folder.stopTitle")}
          text={t("folder.stopText")}
          action={t("folder.stop")}
          onSubmit={async () => {
            await api.stopWatchingFolder(stopping.id);
            await refreshFolders();
          }}
          onClose={() => setStopping(null)}
        />
      )}
    </AdminFrame>
  );
}

export function FolderBadge({ folder }: { folder: WatchedFolder }) {
  const { t } = useTranslation();
  return folder.available ? (
    <Badge tone="success">{t("folders.upToDate")}</Badge>
  ) : (
    <Badge tone="danger">{t("folders.missing")}</Badge>
  );
}

/** What comes from a folder, and which library it goes to. */
export function useFolderDetail() {
  const { t } = useTranslation();
  const { data: libraries = [] } = useQuery(adminQueries.libraries);
  return ({ title, works, libraryId }: WatchedFolder) => {
    const library = libraryName(libraries.find(({ id }) => id === libraryId) ?? { name: "" }, t);
    return title === null
      ? t("folders.detail", { works: t("library.works", { count: works }), library })
      : t("folders.single", { title, library });
  };
}
