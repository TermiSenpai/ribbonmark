import { formatReadingTime } from "@app/i18n";
import {
  BarChart,
  ButtonLink,
  ChipGroup,
  EmptyState,
  GoalCard,
  IconButton,
  MoreLink,
  Panel,
  ShareList,
  Stats,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChartNoAxesColumn, ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { queries, usePreferences } from "../api.ts";
import {
  barsOf,
  historyByDay,
  kindShares,
  type PeriodKind,
  periodKinds,
  periodOf,
  periodTitle,
  streakOf,
  totalsOf,
  weekOf,
} from "../connectors/activity.ts";
import { dayOf } from "../days.ts";
import { kindText } from "../i18n.ts";
import styles from "./activity.module.css";
import { ActivityFrame } from "./activity-frame.tsx";
import { HistoryRows } from "./history-rows.tsx";
import { Problem, problemCode } from "./problem.tsx";

const LAST_ITEMS = 5;

/** How much is read, when and what. */
export function ActivityScreen() {
  const { t, i18n } = useTranslation();
  const { language } = i18n;
  const today = dayOf(new Date());
  const [kind, setKind] = useState<PeriodKind>("month");
  const [offset, setOffset] = useState(0);
  const period = useMemo(() => periodOf(kind, today, offset), [kind, today, offset]);
  const { data: activity, error, refetch } = useQuery(queries.activity);
  const { data: sessions, error: sessionsError } = useQuery(queries.sessions(period));
  const { preferences, isLoaded } = usePreferences();
  const problem = (!activity && error) || (!sessions && sessionsError);
  if (problem) return <Problem code={problemCode(problem)} onRetry={() => void refetch()} />;
  if (!activity || !sessions || !isLoaded) return null;

  const { days, finished } = activity;
  const first = days[0]?.day;
  if (!first) {
    return (
      <ActivityFrame tab="summary">
        <NoActivity isOff={preferences.keepsHistory === false} />
      </ActivityFrame>
    );
  }
  const totals = totalsOf(sessions, finished, period);
  const bars = barsOf(kind, period, days, today, language);
  const most = Math.max(...bars.map(({ seconds }) => seconds));
  const time = (seconds: number) => formatReadingTime(seconds / 60, t);
  const shortValue = (seconds: number) =>
    kind === "year"
      ? (seconds / 3600).toLocaleString(language, { maximumFractionDigits: 1 })
      : String(Math.max(1, Math.round(seconds / 60)));

  return (
    <ActivityFrame
      tab="summary"
      actions={
        <ChipGroup
          hideLabel
          label={t("activity.period")}
          options={periodKinds.map((value) => ({ value, label: t(`activity.${value}`) }))}
          value={kind}
          onChange={(value) => {
            setKind(value);
            setOffset(0);
          }}
        />
      }
    >
      <Goal />
      <div className={styles.period}>
        <h2>{periodTitle(kind, period, today, language, t)}</h2>
        <IconButton
          label={t("activity.previous")}
          disabled={period.from <= first}
          onClick={() => setOffset(offset - 1)}
        >
          <ChevronLeft size="1.25rem" aria-hidden />
        </IconButton>
        <IconButton label={t("activity.next")} disabled={offset === 0} onClick={() => setOffset(offset + 1)}>
          <ChevronRight size="1.25rem" aria-hidden />
        </IconButton>
      </div>
      <Stats
        items={[
          {
            id: "time",
            value: totals.seconds === 0 ? t("time.minutes", { count: 0 }) : time(totals.seconds),
            label: t("activity.time"),
          },
          {
            id: "chapters",
            value: totals.chapters.toLocaleString(language),
            label: t("activity.chapters", { count: totals.chapters }),
          },
          {
            id: "works",
            value: totals.works.toLocaleString(language),
            label: t("activity.works", { count: totals.works }),
          },
          ...(totals.wordsPerMinute === null
            ? []
            : [
                {
                  id: "speed",
                  value: totals.wordsPerMinute.toLocaleString(language),
                  label: t("activity.speed"),
                },
              ]),
        ]}
      />
      {totals.seconds === 0 ? (
        <p className={styles.nothing}>{t("activity.nothingInPeriod")}</p>
      ) : (
        <>
          <div className={styles.columns}>
            <Panel title={t(kind === "year" ? "activity.perMonth" : "activity.perDay")}>
              <BarChart
                label={t(kind === "year" ? "activity.perMonth" : "activity.perDay")}
                bars={bars.map(({ id, label, name, seconds, isNow }) => ({
                  id,
                  label,
                  isNow,
                  size: seconds / most,
                  value: shortValue(seconds),
                  description: t("activity.bar", {
                    name,
                    time: seconds === 0 ? t("activity.nothing") : time(seconds),
                  }),
                }))}
              />
            </Panel>
            <Panel title={t("activity.kinds")}>
              <ShareList
                items={kindShares(sessions).map(({ kind: id, share }) => ({
                  id,
                  share,
                  label: kindText(t, id),
                  value: share.toLocaleString(language, { style: "percent" }),
                }))}
              />
            </Panel>
          </div>
          <Panel
            title={t("activity.history")}
            action={<MoreLink link={<Link to="/activity/history" />}>{t("activity.seeAll")}</MoreLink>}
          >
            <HistoryRows showsDay days={firstItems(historyByDay(sessions), LAST_ITEMS)} />
          </Panel>
        </>
      )}
    </ActivityFrame>
  );
}

function firstItems(days: ReturnType<typeof historyByDay>, count: number) {
  let left = count;
  return days.map((day) => {
    const items = day.items.slice(0, left);
    left -= items.length;
    return { ...day, items };
  });
}

/** Only for whoever has asked for it in the settings. */
function Goal() {
  const { t, i18n } = useTranslation();
  const { data } = useQuery(queries.activity);
  const { preferences } = usePreferences();
  const goal = preferences.dailyGoal ?? 0;
  if (!data || (goal === 0 && !preferences.showsStreak)) return null;
  const today = dayOf(new Date());
  const read = Math.floor((data.days.find(({ day }) => day === today)?.seconds ?? 0) / 60);
  const streak = streakOf(data.days, today, goal);
  const streakText = t("activity.streak", { count: streak });
  const goalText = read >= goal ? t("activity.goalDone") : t("activity.goal", { done: read, goal });
  return (
    <GoalCard
      title={goal > 0 ? goalText : streakText}
      aside={goal > 0 && preferences.showsStreak && streak > 0 && streakText}
      progress={goal > 0 ? { value: read / goal, label: t("activity.goalProgress") } : undefined}
      days={weekOf(data.days, today, goal, i18n.language).map(({ name, ...day }) => ({
        ...day,
        description: t(day.isDone ? "activity.dayDone" : "activity.dayPending", { day: name }),
      }))}
    />
  );
}

export function NoActivity({ isOff }: { isOff: boolean }) {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={<ChartNoAxesColumn size="2rem" aria-hidden />}
      title={t(isOff ? "activity.off" : "activity.empty")}
      text={t(isOff ? "activity.offText" : "activity.emptyText")}
      action={
        isOff ? (
          <ButtonLink variant="primary" link={<Link to="/settings/$page" params={{ page: "privacy" }} />}>
            {t("activity.toPrivacy")}
          </ButtonLink>
        ) : (
          <ButtonLink variant="primary" link={<Link to="/library" />}>
            {t("activity.toLibrary")}
          </ButtonLink>
        )
      }
    />
  );
}
