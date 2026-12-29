import { ApiError, type Backup, backupUrl, type ServerSettings } from "@app/api-contract";
import { Button, Dialog, iconLink, ListRows, Notice, Panel, SelectField, SettingRow } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { DatabaseBackup, Download } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../../account/form-dialog.tsx";
import { startAt } from "../../account/session.ts";
import { useAttempt } from "../../account/use-attempt.ts";
import { adminQueries, refreshAdmin } from "../../admin-queries.ts";
import { api, queryClient } from "../../api.ts";
import { APP_NAME } from "../../app-config.ts";
import { dayText, hourOptions, momentText } from "../../connectors/admin.ts";
import { sizeText } from "../../connectors/files.ts";
import { AdminFrame } from "./frame.tsx";

/** Days and weeks of copies that can be chosen. */
const KEPT = [
  [3, 0],
  [7, 4],
  [14, 8],
  [30, 12],
] as const;

export function BackupsPage() {
  const { t, i18n } = useTranslation();
  const { data: settings } = useQuery(adminQueries.settings);
  const { data: backups } = useQuery(adminQueries.backups);
  const { attempt, problem } = useAttempt();
  const [restoring, setRestoring] = useState<Backup | null>(null);
  /** The start of the server that has to stop. */
  const [waitingFor, setWaitingFor] = useState<string | null>(null);
  const last = backups?.[0];
  const save = (changes: Partial<ServerSettings>) =>
    attempt(async () =>
      queryClient.setQueryData(adminQueries.settings.queryKey, await api.admin.saveSettings(changes)),
    );
  const kept = settings && [settings.dailyBackups, settings.weeklyBackups];
  const keptOptions = kept && [
    ...KEPT,
    // What was written in another way is also there to be seen.
    ...(KEPT.some(([daily, weekly]) => daily === kept[0] && weekly === kept[1]) ? [] : [kept]),
  ];

  return (
    <AdminFrame
      page="backups"
      problem={problem}
      text={
        backups &&
        (last
          ? t("backups.last", {
              when: momentText(new Date(last.createdAt), i18n.language, t).toLocaleLowerCase(i18n.language),
            })
          : t("backups.never"))
      }
      actions={<BackupButton />}
    >
      {settings && kept && keptOptions && (
        <div>
          <SettingRow label={t("backups.hour")} text={t("backups.hourText")}>
            <SelectField
              hideLabel
              label={t("backups.hour")}
              value={String(settings.backupHour)}
              options={hourOptions(i18n.language, t)}
              onChange={(value) => void save({ backupHour: Number(value) })}
            />
          </SettingRow>
          <SettingRow label={t("backups.keep")} text={t("backups.keepText")}>
            <SelectField
              hideLabel
              label={t("backups.keep")}
              value={kept.join()}
              options={keptOptions.map(([daily, weekly]) => ({
                value: `${daily},${weekly}`,
                label: t("backups.kept", { daily, weekly }),
              }))}
              onChange={(value) => {
                const [dailyBackups = 7, weeklyBackups = 4] = value.split(",").map(Number);
                void save({ dailyBackups, weeklyBackups });
              }}
            />
          </SettingRow>
        </div>
      )}
      {backups && backups.length > 0 && (
        <Panel title={t("backups.saved")}>
          <Notice>{t("backups.savedText")}</Notice>
          <ListRows
            rows={backups.map((backup) => {
              const when = dayText(backup.name, i18n.language);
              return {
                id: backup.name,
                icon: <DatabaseBackup size="1.25rem" aria-hidden />,
                title: when,
                detail: sizeText(backup.size, i18n.language),
                aside: (
                  <>
                    <Button onClick={() => setRestoring(backup)}>{t("backups.restore")}</Button>
                    {iconLink(
                      // biome-ignore lint/a11y/useAnchorContent: the button puts its icon and its name.
                      <a
                        href={backupUrl(backup.name)}
                        download={`${APP_NAME.toLowerCase()}-${backup.name}.zip`}
                      />,
                      t("backups.download", { when }),
                      <Download size="1.25rem" aria-hidden />,
                    )}
                  </>
                ),
              };
            })}
          />
        </Panel>
      )}
      {restoring && (
        <FormDialog
          danger
          title={t("backups.restoreTitle", { when: dayText(restoring.name, i18n.language) })}
          text={t("backups.restoreText")}
          action={t("backups.restore")}
          onSubmit={async () => {
            const { startedAt } = await api.admin.getOverview();
            await api.admin.restoreBackup(restoring.name);
            setWaitingFor(startedAt);
          }}
          onClose={() => setRestoring(null)}
        />
      )}
      {waitingFor && <Restoring stopping={waitingFor} />}
    </AdminFrame>
  );
}

export function BackupButton() {
  const { t } = useTranslation();
  const { attempt, isBusy } = useAttempt();
  const [failed, setFailed] = useState(false);
  const create = async () => {
    setFailed(!(await attempt(() => api.admin.runTask("backup"))));
    await refreshAdmin();
  };
  return (
    <>
      <Button variant="primary" disabled={isBusy} onClick={() => void create()}>
        <DatabaseBackup size="1.125rem" aria-hidden />
        <span aria-live="polite">{isBusy ? t("backups.creating") : t("backups.create")}</span>
      </Button>
      {failed && (
        <Dialog
          title={t("backups.create")}
          text={t("backups.failed")}
          onClose={() => setFailed(false)}
          actions={
            <Button variant="primary" onClick={() => setFailed(false)}>
              {t("actions.close")}
            </Button>
          }
        />
      )}
    </>
  );
}

const ASK_MS = 1500;
const PATIENCE_MS = 120_000;

/** Whether it is another start of the server that answers. The session may not be in that copy. */
async function isBack(stopping: string): Promise<boolean> {
  try {
    return (await api.admin.getOverview()).startedAt !== stopping;
  } catch (error) {
    return error instanceof ApiError && error.code !== "network" && error.code !== "server.unexpected";
  }
}

/** The server stops, puts the copy in its place and starts by itself. */
function Restoring({ stopping }: { stopping: string }) {
  const { t } = useTranslation();
  const [isLate, setLate] = useState(false);
  useEffect(() => {
    const since = Date.now();
    const timer = window.setInterval(async () => {
      if (await isBack(stopping)) startAt("/");
      else setLate(Date.now() - since > PATIENCE_MS);
    }, ASK_MS);
    return () => window.clearInterval(timer);
  }, [stopping]);
  return (
    <Dialog
      title={t("backups.restoring")}
      text={isLate ? t("backups.notBack") : t("backups.restoringText")}
      onClose={() => {}}
      actions={null}
    />
  );
}
