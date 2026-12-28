import type { ImportDetail } from "@app/api-contract";
import { Button, cx, Dialog, PageHeader, Steps } from "@app/ui";
import { Link, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, queries, queryClient, refreshImports } from "../api.ts";
import { stepsOf } from "../connectors/imports.ts";
import type { Review, ReviewData } from "../importing/review.ts";
import { forgetSender } from "../importing/senders.ts";
import type { StepId } from "../importing/steps.ts";
import { forgetReview, type useReview } from "../importing/use-review.ts";
import { useWorkActions } from "../library/work-actions.tsx";
import styles from "./import.module.css";
import screens from "./screens.module.css";

/** What each step of the review receives. */
export type ReviewStep = {
  detail: ImportDetail;
  kept: ReturnType<typeof useReview>;
  isBusy: boolean;
  go: (step: StepId) => void;
  finish: (data: ReviewData | null) => void;
};

/** The frame of every step: where it is, how to leave it and what comes next. */
export function ImportStep({
  importId,
  title,
  text,
  step,
  review,
  footer,
  children,
}: {
  importId?: string | undefined;
  title: string;
  text: string;
  step: StepId;
  review: Review | null;
  footer: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { run } = useWorkActions();
  const navigate = useNavigate();
  const [isAsking, setAsking] = useState(false);
  const leave = () => navigate({ to: "/create" });
  const cancel = async () => {
    setAsking(false);
    await run(
      () => api.deleteImport(importId!),
      async () => {
        // This screen would ask again for something that is not there.
        await leave();
        queryClient.removeQueries({ queryKey: queries.import(importId!).queryKey });
        forgetSender(importId!);
        forgetReview(importId!);
        await refreshImports();
      },
    );
  };
  const frame = useRef<HTMLDivElement>(null);
  // The button that brought here is gone, and the focus with it.
  useEffect(() => {
    const heading = frame.current?.querySelector("h1");
    if (step === "files" || !heading || document.activeElement !== document.body) return;
    heading.tabIndex = -1;
    heading.focus();
  }, [step]);
  return (
    <div ref={frame} className={cx(screens.page, styles.step)}>
      <PageHeader
        title={title}
        text={text}
        back={{ label: t("nav.back"), link: <Link to="/create" /> }}
        actions={
          <Button variant="ghost" onClick={() => (importId ? setAsking(true) : void leave())}>
            {t("import.cancel")}
          </Button>
        }
      />
      <Steps label={t("import.steps")} steps={stepsOf(review, t)} current={step} />
      {children}
      <div className={styles.footer}>{footer}</div>
      {isAsking && (
        <Dialog
          title={t("import.cancelTitle")}
          text={t("import.cancelText")}
          onClose={() => setAsking(false)}
          actions={
            <>
              <Button variant="ghost" onClick={() => setAsking(false)}>
                {t("import.keep")}
              </Button>
              <Button variant="danger" onClick={() => void cancel()}>
                {t("import.cancelNow")}
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}
