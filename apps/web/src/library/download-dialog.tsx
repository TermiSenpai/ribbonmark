import type { WorkDetail, WorkSummary } from "@app/api-contract";
import { Button, Checkbox, Dialog, EntryForm, Notice, SelectField } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { download, downloads, queries } from "../api.ts";
import { idsOf, NEXT_CHAPTERS, type Reach, reachesOf, weightOf } from "../connectors/downloads.ts";
import { sizeText } from "../connectors/files.ts";
import type { DownloadPlan } from "../offline/downloads.ts";
import { useFreeSpace } from "../offline/space.ts";
import { useDownload, useOnline } from "../offline/use-offline.ts";
import styles from "./work-actions.module.css";

type Props = { work: Pick<WorkSummary, "id" | "title">; onClose: () => void };

/** Asks for what is wanted of a work, and says what it will take. */
export function DownloadDialog({ work, onClose }: Props) {
  const { t } = useTranslation();
  const { data: detail } = useQuery(queries.work(work.id));
  if (!downloads.isPossible)
    return (
      <Dialog
        title={t("downloads.dialogTitle", { title: work.title })}
        onClose={onClose}
        actions={
          <Button variant="primary" onClick={onClose}>
            {t("reader.dismiss")}
          </Button>
        }
      >
        <Notice>{t("downloads.insecure")}</Notice>
      </Dialog>
    );
  return detail ? <Choices work={detail} onClose={onClose} /> : null;
}

function Choices({ work, onClose }: { work: WorkDetail; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const form = useId();
  const kept = useDownload(work.id);
  const isOnline = useOnline();
  const { data: sizes } = useQuery(queries.sizes(work.id));
  const free = useFreeSpace(0);
  const [reach, setReach] = useState<Reach>("all");
  const [pictures, setPictures] = useState<DownloadPlan["pictures"]>(kept?.plan.pictures ?? "original");
  const [sounds, setSounds] = useState(kept?.plan.sounds ?? true);
  const nextId = work.next?.id;
  const reaches = reachesOf(work.chapters, nextId);
  const chapterIds = idsOf(reach, work.chapters, nextId);
  const weight = sizes && weightOf(sizes, chapterIds, sounds);
  const size = (bytes: number) => sizeText(bytes, i18n.language);
  // What there is already does not have to fit again.
  const isTooMuch = !kept && pictures === "original" && weight && free !== null && weight.total > free;
  const reachText = {
    all: t("downloads.all"),
    next: t("downloads.next", { count: NEXT_CHAPTERS }),
    unread: t("downloads.unread"),
  };

  const start = () => {
    if (!isOnline) return;
    onClose();
    download(work, { chapterIds, pictures, sounds });
  };
  const estimate = () => {
    if (!weight) return null;
    if (isTooMuch) return t("downloads.noRoom", { size: size(weight.total), free: size(free) });
    const takes = t(pictures === "light" ? "downloads.takesLess" : "downloads.takes", {
      size: size(weight.total),
    });
    return free === null ? takes : t("downloads.takesFree", { takes, free: size(free) });
  };

  return (
    <Dialog
      title={t("downloads.dialogTitle", { title: work.title })}
      text={t("downloads.dialogText")}
      onClose={onClose}
      actions={
        <>
          {kept && (
            <Button
              variant="danger"
              onClick={() => {
                onClose();
                void downloads.remove(work.id);
              }}
            >
              {t("downloads.removeAction")}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            {t("actions.cancel")}
          </Button>
          <Button variant="primary" type="submit" form={form} disabled={!isOnline}>
            {t("downloads.action")}
          </Button>
        </>
      }
    >
      <EntryForm id={form} onSubmit={start}>
        {reaches.length > 1 && (
          <SelectField
            label={t("downloads.which")}
            options={reaches.map((value) => ({ value, label: reachText[value] }))}
            value={reach}
            onChange={setReach}
          />
        )}
        {(!sizes || sizes.some((chapter) => chapter.pictures > 0)) && (
          <SelectField
            label={t("downloads.quality")}
            options={[
              { value: "original", label: t("downloads.original") },
              { value: "light", label: t("downloads.light") },
            ]}
            value={pictures}
            onChange={setPictures}
          />
        )}
        {weight && weight.sounds > 0 && (
          <fieldset className={styles.choice}>
            <legend>{t("downloads.sounds")}</legend>
            <Checkbox checked={sounds} onChange={setSounds}>
              {t("downloads.includeSounds", { size: size(weight.sounds) })}
            </Checkbox>
          </fieldset>
        )}
        <p className={styles.count} role="status">
          {isOnline ? estimate() : t("downloads.offline")}
        </p>
      </EntryForm>
    </Dialog>
  );
}
