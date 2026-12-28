import type { ImportDetail } from "@app/api-contract";
import { useEffect, useRef, useState } from "react";
import { formOf, type WorkForm } from "../connectors/creations.ts";
import { type ChosenCover, dataOf, type Review, startReview, withChapters } from "./review.ts";

/** The data of the work, once that step has been opened. */
export type DataDraft = { form: WorkForm; cover: ChosenCover; source: string };
type Kept = { review: Review; draft: DataDraft | null };

const keyOf = (importId: string) => `import-${importId}`;
const KEEP_MS = 400;

function read(detail: ImportDetail): Kept {
  try {
    const kept = JSON.parse(sessionStorage.getItem(keyOf(detail.id)) ?? "null") as Kept | null;
    // The picture that was sent can no longer be shown.
    if (kept) return { ...kept, draft: kept.draft?.cover === "sent" ? null : kept.draft };
  } catch {
    // It begins again.
  }
  return { review: startReview(detail.units), draft: null };
}

export const forgetReview = (importId: string) => {
  try {
    sessionStorage.removeItem(keyOf(importId));
  } catch {
    // It goes when the page is closed.
  }
};

/** What has been decided about an import. It is still there if the page is opened again. */
export function useReview(detail: ImportDetail, language: string) {
  const [kept, setKept] = useState(() => read(detail));
  // Divided again, the chapters are others.
  const review = withChapters(kept.review, detail.units);
  const latest = useRef(kept);
  latest.current = { ...kept, review };

  useEffect(() => {
    const save = () => {
      try {
        sessionStorage.setItem(keyOf(detail.id), JSON.stringify(kept));
      } catch {
        // It lasts until the page is closed.
      }
    };
    const timer = window.setTimeout(save, KEEP_MS);
    return () => window.clearTimeout(timer);
  }, [detail.id, kept]);

  const change = (next: Review) => setKept({ ...latest.current, review: next });
  const isCurrent = kept.draft?.source === review.source;
  const fresh = () => {
    const { work, cover } = dataOf(review, detail.units, language);
    return { form: formOf(work, language), cover, source: review.source };
  };
  const draft = isCurrent && kept.draft ? kept.draft : null;
  return {
    review,
    change,
    draft,
    fresh,
    changeDraft: (next: DataDraft) => setKept({ ...latest.current, draft: next }),
  };
}
