import type { Chapter } from "@app/api-contract";
import { formatTimeAgo } from "@app/i18n";
import { Button, Dialog } from "@app/ui";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { now, personalStorage, positions } from "../api.ts";
import { otherPlace, rememberAnswer } from "./ahead.ts";

const device = {
  storage: personalStorage,
  isOwn: (chapterId: string, readAt: string) => positions.isOwn(chapterId, readAt),
};

/** Another device went further on in the work: nobody but the reader knows which place is the good one. */
export function AheadDialog({ chapter }: { chapter: Chapter }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [isAnswered, setAnswered] = useState(false);
  const other = isAnswered ? null : otherPlace(chapter, device);
  if (!other) return null;
  const answer = () => {
    rememberAnswer(personalStorage, chapter.workId, other.chapterId);
    setAnswered(true);
  };
  const readAt = new Date(other.readAt);
  const isRecent = now().getTime() - readAt.getTime() < 60_000;
  return (
    <Dialog
      title={t("ahead.title")}
      text={t("ahead.text", {
        here: chapter.number,
        there: other.number,
        when: isRecent ? t("ahead.now") : formatTimeAgo(readAt, i18n.language, t, now()),
        where: t(`ahead.on.${other.device ?? "other"}`),
      })}
      onClose={answer}
      actions={
        <>
          <Button onClick={answer}>{t("ahead.stay", { number: chapter.number })}</Button>
          <Button
            variant="primary"
            onClick={() => {
              answer();
              void navigate({ to: "/read/$chapterId", params: { chapterId: other.chapterId } });
            }}
          >
            {t("ahead.go", { number: other.number })}
          </Button>
        </>
      }
    />
  );
}
