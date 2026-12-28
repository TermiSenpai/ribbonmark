import type { PastReading, WorkDetail } from "@app/api-contract";
import { Button, Dialog, ListRows, Panel } from "@app/ui";
import { History } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api, refreshActivity, refreshWorks } from "../api.ts";
import { datesText } from "../connectors/activity.ts";
import { dayOf } from "../days.ts";
import { useWorkActions } from "../library/work-actions.tsx";
import { WorkReview } from "../library/work-review.tsx";
import styles from "./work.module.css";

/** What was thought of a work, once there is something to think, and the other times it was read. */
export function WorkOpinion({ work }: { work: WorkDetail }) {
  const { t } = useTranslation();
  const isRead = work.review !== null || work.state === "finished" || work.readings.length > 0;
  if (!isRead) return null;
  return (
    <div className={styles.opinion}>
      <Panel title={t("review.title")}>
        <WorkReview key={work.id} work={work} />
      </Panel>
      {work.readings.length > 0 && <Readings work={work} />}
    </div>
  );
}

function Readings({ work }: { work: WorkDetail }) {
  const { t, i18n } = useTranslation();
  const { run } = useWorkActions();
  const [chosen, setChosen] = useState<PastReading | null>(null);
  const today = dayOf(new Date());
  const restore = (id: string) =>
    void run(
      () => api.restoreReading(id),
      () => Promise.all([refreshWorks(), refreshActivity()]),
    );
  return (
    <Panel title={t("review.readings")}>
      <ListRows
        rows={work.readings.map((reading) => {
          const { id, startedAt, finishedAt } = reading;
          const dates = datesText(startedAt, finishedAt ?? startedAt, today, i18n.language, "short");
          return {
            id,
            icon: <History size="1.25rem" aria-hidden />,
            title: dates,
            detail: t(finishedAt ? "review.readingEnd" : "review.readingPart"),
            aside: (
              <Button
                variant="ghost"
                aria-label={t("review.restoreLabel", { dates })}
                // With nothing read since then there is nothing to lose.
                onClick={() => (work.reading ? setChosen(reading) : restore(id))}
              >
                {t("review.restore")}
              </Button>
            ),
          };
        })}
      />
      {chosen && (
        <Dialog
          title={t("review.restoreTitle")}
          text={t("review.restoreText")}
          onClose={() => setChosen(null)}
          actions={
            <>
              <Button variant="ghost" onClick={() => setChosen(null)}>
                {t("actions.cancel")}
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  setChosen(null);
                  restore(chosen.id);
                }}
              >
                {t("review.restore")}
              </Button>
            </>
          }
        />
      )}
    </Panel>
  );
}
