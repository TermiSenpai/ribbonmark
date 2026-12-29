import { Button, Panel, SettingRow } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAttempt } from "../account/use-attempt.ts";
import { api, queries, queryClient, refreshWorks } from "../api.ts";
import { followingText } from "../connectors/catalogs.ts";
import styles from "./work.module.css";

/** Where the new chapters of a work come from, for the ones that were brought from a catalog. */
export function WorkFollowing({ workId }: { workId: string }) {
  const { t, i18n } = useTranslation();
  const query = queries.following(workId);
  const { data: following } = useQuery(query);
  const { attempt, problem, isBusy } = useAttempt();
  const [coming, setComing] = useState<number>();
  if (!following) return null;
  const refresh = () => queryClient.invalidateQueries({ queryKey: query.queryKey });
  const check = () =>
    attempt(async () => {
      setComing(undefined);
      const { chapters } = await api.checkFollowing(workId).finally(refresh);
      setComing(chapters);
      if (chapters > 0) await refreshWorks();
    });
  return (
    <Panel title={t("following.title")}>
      <SettingRow
        label={t("following.label")}
        text={followingText(following, i18n.language, t)}
        problem={problem}
        below
      >
        <span className={styles.bar}>
          <Button disabled={isBusy || !following.active} onClick={() => void check()}>
            {t("following.check")}
          </Button>
          <Button
            variant="ghost"
            disabled={isBusy}
            onClick={() => void attempt(() => api.stopFollowing(workId).then(refresh))}
          >
            {t("following.stop")}
          </Button>
        </span>
      </SettingRow>
      <p role="status" className={styles.muted}>
        {coming !== undefined &&
          (coming > 0 ? t("following.coming", { count: coming }) : t("following.none"))}
      </p>
    </Panel>
  );
}
