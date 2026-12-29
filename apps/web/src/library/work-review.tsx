import type { Review, WorkDetail } from "@app/api-contract";
import { Button, RatingField, TextAreaField } from "@app/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { changes, refreshWorks } from "../api.ts";
import styles from "./work-review.module.css";

const SAVE_DELAY_MS = 1000;
const NOTHING: Review = { rating: null, text: "" };

/** What whoever reads a work thinks of it. It is saved on its own and nobody else sees it. */
export function WorkReview({ work }: { work: WorkDetail }) {
  const { t } = useTranslation();
  const [review, setReview] = useState(work.review ?? NOTHING);
  const [failed, setFailed] = useState(false);
  /** What is not saved yet, if there is anything. */
  const pending = useRef<Review | null>(null);
  const timer = useRef(0);
  /** One after another, so that what was written last is what stays. */
  const queue = useRef(Promise.resolve());

  const save = useCallback(() => {
    window.clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      const wanted = pending.current;
      if (!wanted) return;
      pending.current = null;
      try {
        await changes.saveReview(work.id, { ...wanted, text: wanted.text.trim() });
        setFailed(false);
        await refreshWorks();
      } catch {
        pending.current ??= wanted;
        setFailed(true);
      }
    });
  }, [work.id]);

  useEffect(() => save, [save]);

  const change = (changes: Partial<Review>, delay: number) => {
    const next = { ...review, ...changes };
    setReview(next);
    pending.current = next;
    window.clearTimeout(timer.current);
    if (delay === 0) save();
    else timer.current = window.setTimeout(save, delay);
  };

  const { rating, text } = review;
  return (
    <div className={styles.review}>
      <RatingField
        label={t("review.rating")}
        value={rating}
        valueText={rating === null ? t("review.none") : t("review.value", { rating })}
        clearLabel={t("review.clear")}
        onChange={(value) => change({ rating: value }, 0)}
      />
      <TextAreaField
        label={t("review.text")}
        hint={t("review.private")}
        placeholder={t("review.placeholder")}
        maxLength={10_000}
        value={text}
        onChange={(value) => change({ text: value }, SAVE_DELAY_MS)}
        onBlur={save}
      />
      <div role="status">
        {failed && (
          <p className={styles.failed}>
            {t("review.failed")}{" "}
            <Button variant="ghost" onClick={save}>
              {t("review.retry")}
            </Button>
          </p>
        )}
      </div>
    </div>
  );
}
