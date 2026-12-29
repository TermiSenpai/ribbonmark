import { Button, EmptyState, IconButton, PageHeader, Panel, UpdateGrid } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { CheckCheck, RefreshCw, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, now, queries, refreshWorks, usePreferences } from "../api.ts";
import { updatesByDay } from "../connectors/catalogue.ts";
import { useWorkActions } from "../library/work-actions.tsx";
import { updateItem } from "../library/work-items.tsx";
import { Problem, problemCode } from "./problem.tsx";
import styles from "./screens.module.css";

/** Chapters that have arrived to the works, by day. */
export function UpdatesScreen() {
  const { t, i18n } = useTranslation();
  const { data: works, error, refetch } = useQuery(queries.works);
  const { preferences, isLoaded, change } = usePreferences();
  const { run } = useWorkActions();
  const [isLooking, setLooking] = useState(false);
  const days = useMemo(
    () => updatesByDay(works ?? [], preferences.updatesSeenAt, new Date()),
    [works, preferences.updatesSeenAt],
  );
  if (error && !works) return <Problem code={problemCode(error)} onRetry={() => void refetch()} />;
  if (!works || !isLoaded) return null;
  const { updatesSeenAt = "" } = preferences;
  const unseen = days
    .flatMap(({ items }) => items.flatMap(({ chapters }) => chapters))
    .filter(({ addedAt }) => addedAt > updatesSeenAt).length;

  const look = async () => {
    setLooking(true);
    await run(async () => {
      if ((await api.refreshLibrary()).changed) await refreshWorks();
    });
    setLooking(false);
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title={t("updates.title")}
        text={days.length > 0 && (unseen > 0 ? t("updates.summary", { count: unseen }) : t("updates.seen"))}
        actions={
          <>
            {unseen > 0 && (
              <Button
                variant="ghost"
                iconOnPhone
                onClick={() => change({ updatesSeenAt: now().toISOString() })}
              >
                <CheckCheck size="1.25rem" aria-hidden />
                <span>{t("updates.markSeen")}</span>
              </Button>
            )}
            <IconButton
              tone="filled"
              label={t(isLooking ? "updates.refreshing" : "updates.refresh")}
              disabled={isLooking}
              onClick={() => void look()}
            >
              <RefreshCw size="1.25rem" aria-hidden />
            </IconButton>
          </>
        }
      />
      {days.length === 0 ? (
        <EmptyState
          icon={<Sparkles size="2rem" aria-hidden />}
          title={t("updates.empty")}
          text={t("updates.emptyText")}
        />
      ) : (
        days.map(({ day, items }) => (
          <Panel key={day} title={t(`updates.${day}`)}>
            <UpdateGrid items={items.map((item) => updateItem(item, i18n.language, t))} />
          </Panel>
        ))
      )}
    </div>
  );
}
