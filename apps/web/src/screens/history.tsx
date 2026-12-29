import { formatReadingTime } from "@app/i18n";
import { Button, Panel } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, queries, refreshActivity, usePreferences } from "../api.ts";
import { dayTitle, historyByDay } from "../connectors/activity.ts";
import { dayOf } from "../days.ts";
import { ClearHistory } from "../library/clear-history.tsx";
import { useWorkActions } from "../library/work-actions.tsx";
import styles from "./activity.module.css";
import { NoActivity } from "./activity.tsx";
import { ActivityFrame } from "./activity-frame.tsx";
import { HistoryRows } from "./history-rows.tsx";
import { Problem, problemCode } from "./problem.tsx";

/** Days with something read that are brought at once. */
const DAYS = 14;

/** What was read, day by day. */
export function HistoryScreen() {
  const { t, i18n } = useTranslation();
  const today = dayOf(new Date());
  const { run } = useWorkActions();
  const { preferences, isLoaded } = usePreferences();
  const { data: activity, error, refetch } = useQuery(queries.activity);
  const [shown, setShown] = useState(DAYS);
  const [isClearing, setClearing] = useState(false);
  const days = activity?.days ?? [];
  const from = days.at(-shown)?.day ?? days[0]?.day;
  const { data: sessions, error: sessionsError } = useQuery({
    ...queries.sessions(from ? { from } : {}),
    enabled: from !== undefined,
  });
  const history = useMemo(() => historyByDay(sessions ?? []), [sessions]);
  const problem = (!activity && error) || (!sessions && sessionsError);
  if (problem) return <Problem code={problemCode(problem)} onRetry={() => void refetch()} />;
  if (!activity || !isLoaded) return null;

  const remove = (day: string, workId: string) =>
    void run(() => api.deleteActivity({ from: day, to: day, workId }), refreshActivity);

  return (
    <ActivityFrame
      tab="history"
      actions={
        days.length > 0 && (
          <Button variant="ghost" iconOnPhone onClick={() => setClearing(true)}>
            <Trash2 size="1.125rem" aria-hidden />
            <span>{t("activity.clear")}</span>
          </Button>
        )
      }
    >
      {days.length === 0 ? (
        <NoActivity isOff={preferences.keepsHistory === false} />
      ) : (
        history.map((group) => (
          <Panel
            key={group.day}
            title={t("activity.dayTime", {
              day: dayTitle(group.day, today, i18n.language, t),
              time: formatReadingTime(group.seconds / 60, t),
            })}
          >
            <HistoryRows days={[group]} onRemove={remove} />
          </Panel>
        ))
      )}
      {days.length > shown && (
        <Button className={styles.more} onClick={() => setShown(shown + DAYS)}>
          {t("activity.more")}
        </Button>
      )}
      {isClearing && <ClearHistory onClose={() => setClearing(false)} />}
    </ActivityFrame>
  );
}
