import type { ImportDetail } from "@app/api-contract";
import { Notice } from "@app/ui";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api, queries, queryClient, refreshImports } from "../api.ts";
import { reasonText, stepsOf } from "../connectors/imports.ts";
import { planOf, type ReviewData } from "../importing/review.ts";
import type { StepId } from "../importing/steps.ts";
import { useReview } from "../importing/use-review.ts";
import { useWorkActions } from "../library/work-actions.tsx";
import { ImportChapters } from "./import-chapters.tsx";
import { ImportData } from "./import-data.tsx";
import { ImportDestination } from "./import-destination.tsx";
import type { ReviewStep } from "./import-step.tsx";

/** What was read, before it is in the library: where it goes, its chapters and its data. */
export function ImportReview({ detail, step }: { detail: ImportDetail; step: StepId | undefined }) {
  const { t, i18n } = useTranslation();
  const { run } = useWorkActions();
  const navigate = useNavigate();
  const kept = useReview(detail, i18n.language);
  const [isBusy, setBusy] = useState(false);
  const { review } = kept;
  const { id, units, error } = detail;
  // A step that is no longer there after choosing another destination.
  const current = stepsOf(review, t).find((known) => known.id === step)?.id ?? "destination";

  const go = (next: StepId) => {
    void navigate({
      to: "/create/import/$importId",
      params: { importId: id },
      search: next === "destination" || next === "files" ? {} : { step: next },
    });
  };
  const finish = async (data: ReviewData | null) => {
    setBusy(true);
    await run(
      () => api.finishImport(id, planOf(review, units, data)),
      () =>
        Promise.all([
          refreshImports(),
          queryClient.invalidateQueries({ queryKey: queries.import(id).queryKey }),
        ]),
    );
    setBusy(false);
  };
  const props: ReviewStep = { detail, kept, isBusy, go, finish: (data) => void finish(data) };

  return (
    <>
      {error && <Notice tone="warning">{t("import.saveFailed", { reason: reasonText(error, t) })}</Notice>}
      {current === "chapters" ? (
        <ImportChapters {...props} />
      ) : current === "data" ? (
        <ImportData {...props} />
      ) : (
        <ImportDestination {...props} />
      )}
    </>
  );
}
