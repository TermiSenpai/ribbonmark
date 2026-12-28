import type { ImportUnit, Warning } from "@app/api-contract";
import { Button, ChapterReview, Dialog, Notice, TextField } from "@app/ui";
import { useQueries } from "@tanstack/react-query";
import { CheckCheck, CircleOff, Combine, PenLine, Scissors } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, queries, queryClient } from "../api.ts";
import { countTexts } from "../connectors/imports.ts";
import { warningText } from "../i18n.ts";
import {
  includedUnits,
  joinSelected,
  moveChapter,
  numbered,
  patternFor,
  patternText,
  type ReviewBlock,
  type ReviewChapter,
  renameChapter,
  reviewText,
  selectChapter,
  splitChapter,
  toggleChapter,
} from "../importing/review.ts";
import { useMedia } from "../library/use-media.ts";
import { useWorkActions } from "../library/work-actions.tsx";
import styles from "./import.module.css";
import { ImportStep, type ReviewStep } from "./import-step.tsx";

/** The chapters as they will be: which ones, in what order, joined, divided and with their titles. */
export function ImportChapters({ detail, kept, isBusy, go, finish }: ReviewStep) {
  const { t, i18n } = useTranslation();
  const { review, change } = kept;
  const isPhone = useMedia("(width < 45rem)");
  const hasSide = useMedia("(width >= 70rem)");
  const [dialog, setDialog] = useState<"divide" | "edit" | null>(null);
  const { chapters, selected, destination } = review;
  const units = includedUnits(review, detail.units).map((index) => detail.units[index]!);
  const names = numbered(chapters, destination === "add" ? review.next : undefined);
  const nameOf = (index: number) => {
    const { number, title } = names[index]!;
    return title ?? (number === null ? t("import.untitled") : t("work.chapter", { number }));
  };
  const chosen = chapters.filter(({ id }) => selected.includes(id));
  const [only] = chosen.length === 1 ? chosen : [];
  const text = useReviewText(detail.id, only, review.source);
  const allOut = chosen.length > 0 && chosen.every(({ included }) => !included);
  const isReady = chapters.some(({ included }) => included);
  const onlyName = only ? nameOf(chapters.indexOf(only)) : "";
  const about = only && (
    <About
      key={only.id}
      chapter={only}
      text={text}
      onRename={(title) => change(renameChapter(review, only.id, title))}
    />
  );
  // It looks in the text, and the pages of these are pictures.
  const pattern = units.some(({ format }) => !["package", "comic", "pdf"].includes(format ?? "")) && (
    <Pattern
      importId={detail.id}
      units={detail.units}
      included={includedUnits(review, detail.units)}
      isEdited={review.isEdited}
    />
  );

  return (
    <ImportStep
      importId={detail.id}
      title={t("import.chaptersTitle")}
      text={t("import.source", {
        name: units.length > 1 ? t("import.files", { count: units.length }) : (units[0]?.name ?? ""),
        chapters: t("work.chapters", { count: chapters.length }),
      })}
      step="chapters"
      review={review}
      footer={
        <>
          <Button onClick={() => go("destination")}>{t("import.back")}</Button>
          <Button
            variant="primary"
            disabled={!isReady || isBusy}
            onClick={() => (destination === "new" ? go("data") : finish(null))}
          >
            {t(
              destination === "new"
                ? "import.toData"
                : destination === "add"
                  ? "import.finishAdd"
                  : "import.finishReplace",
            )}
          </Button>
        </>
      }
    >
      <Warnings warnings={units.flatMap(({ warnings }) => warnings)} />
      <div className={styles.columns}>
        <div className={styles.list}>
          {!hasSide && pattern}
          <div className={styles.tools} role="toolbar" aria-label={t("import.tools")}>
            <p role="status">
              {chosen.length === 0 ? t("import.selectHint") : t("import.selected", { count: chosen.length })}
            </p>
            {chosen.length > 0 && (
              <span>
                <Button
                  variant="ghost"
                  iconOnPhone
                  disabled={chosen.length < 2}
                  onClick={() => change(joinSelected(review))}
                >
                  <Combine size="1.125rem" aria-hidden />
                  <span>{t("import.join")}</span>
                </Button>
                <Button variant="ghost" iconOnPhone disabled={!only} onClick={() => setDialog("divide")}>
                  <Scissors size="1.125rem" aria-hidden />
                  <span>{t("import.divide")}</span>
                </Button>
                <Button
                  variant="ghost"
                  iconOnPhone
                  onClick={() => change(toggleChapter(review, selected, allOut))}
                >
                  {allOut ? (
                    <CheckCheck size="1.125rem" aria-hidden />
                  ) : (
                    <CircleOff size="1.125rem" aria-hidden />
                  )}
                  <span>{t(allOut ? "import.includeBack" : "import.exclude")}</span>
                </Button>
                {!hasSide && (
                  <Button variant="ghost" iconOnPhone disabled={!only} onClick={() => setDialog("edit")}>
                    <PenLine size="1.125rem" aria-hidden />
                    <span>{t("import.edit")}</span>
                  </Button>
                )}
              </span>
            )}
          </div>
          {!isReady && <Notice tone="warning">{t("import.needsChapters")}</Notice>}
          <ChapterReview
            handles={isPhone ? "end" : "start"}
            labels={{
              include: (name) => t("import.include", { name }),
              handle: (name) => t("editor.moveHandle", { name }),
              moved: (name, place, total) => t("editor.moved", { name, place, total }),
            }}
            rows={chapters.map((chapter, index) => ({
              id: chapter.id,
              name: nameOf(index),
              number: names[index]!.number === null ? "" : String(names[index]!.number),
              title: nameOf(index),
              untitled: names[index]!.title === null,
              included: chapter.included,
              selected: selected.includes(chapter.id),
              ...detailOf(chapter),
            }))}
            onInclude={(id, included) => change(toggleChapter(review, [id], included))}
            onSelect={(id) => change(selectChapter(review, id))}
            onMove={(id, to) => change(moveChapter(review, id, to))}
          />
        </div>
        {hasSide && (
          <div className={styles.side}>
            {pattern}
            {about}
          </div>
        )}
      </div>
      {dialog === "edit" && only && (
        <Dialog
          title={onlyName}
          onClose={() => setDialog(null)}
          actions={
            <Button variant="primary" onClick={() => setDialog(null)}>
              {t("actions.done")}
            </Button>
          }
        >
          {about}
        </Dialog>
      )}
      {dialog === "divide" && only && text && (
        <Divide
          name={onlyName}
          text={text}
          onClose={() => setDialog(null)}
          onDivide={(at) => {
            setDialog(null);
            change(splitChapter(review, only.id, text, at));
          }}
        />
      )}
    </ImportStep>
  );

  function detailOf(chapter: ReviewChapter) {
    const counts = countTexts([chapter], i18n.language, t);
    if (counts.length === 0) return { detail: t("import.empty"), warning: true };
    if (!isPhone) return { detail: counts.join(", ") };
    const { words } = chapter;
    return { detail: words > 0 ? new Intl.NumberFormat(i18n.language).format(words) : counts[0]! };
  }
}

/** The text of a chapter, from every file it is made of. Null while it is on its way. */
function useReviewText(importId: string, chapter: ReviewChapter | undefined, source: string) {
  const parts = chapter?.parts ?? [];
  const texts = useQueries({
    queries: parts.map((part) => queries.importText(importId, part.unit, part.chapter, source)),
  });
  if (!chapter || texts.some(({ data }) => !data)) return null;
  return reviewText(
    chapter,
    texts.map(({ data }) => data!),
  );
}

const WARNINGS = 50;

function Warnings({ warnings }: { warnings: Warning[] }) {
  const { t } = useTranslation();
  if (warnings.length === 0) return null;
  const lines = [...new Set(warnings.map((warning) => warningText(t, warning)))];
  if (lines.length === 1) return <Notice tone="warning">{lines[0]}</Notice>;
  return (
    <Notice tone="warning">
      <details className={styles.warnings}>
        <summary>{t("import.warnings", { count: lines.length })}</summary>
        <ul>
          {lines.slice(0, WARNINGS).map((line) => (
            <li key={line}>{line}</li>
          ))}
          {lines.length > WARNINGS && <li>{t("import.moreWarnings", { count: lines.length - WARNINGS })}</li>}
        </ul>
      </details>
    </Notice>
  );
}

/** Looks for the chapters again with the text that opens them. */
function Pattern({
  importId,
  units,
  included,
  isEdited,
}: {
  importId: string;
  units: ImportUnit[];
  included: number[];
  isEdited: boolean;
}) {
  const { t } = useTranslation();
  const { run } = useWorkActions();
  const applied = units[included[0] ?? 0]?.pattern ?? null;
  const [typed, setTyped] = useState(applied ? patternText(applied, t) : "");
  const [isBusy, setBusy] = useState(false);
  const matches = included.reduce((sum, index) => sum + units[index]!.matches, 0);
  const apply = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    await run(
      async () => {
        for (const index of included) await api.splitImport(importId, index, patternFor(typed, t));
      },
      () => queryClient.invalidateQueries({ queryKey: queries.import(importId).queryKey }),
    );
    setBusy(false);
  };
  const result = !applied
    ? t(isEdited ? "import.patternLoses" : "import.patternHint")
    : matches === 0
      ? t("import.patternNone")
      : t("import.matches", { count: matches });
  return (
    <form className={styles.pattern} onSubmit={apply}>
      <TextField
        label={t("import.pattern")}
        placeholder={t("import.patternExample")}
        hint={result}
        maxLength={200}
        autoComplete="off"
        spellCheck={false}
        value={typed}
        onChange={setTyped}
      />
      <Button type="submit" disabled={isBusy || patternFor(typed, t) === applied}>
        {t(isBusy ? "import.patternBusy" : "import.patternApply")}
      </Button>
    </form>
  );
}

const START_BLOCKS = 8;

/** The title of the selected chapter, to change it, and how its text begins, to know which one it is. */
function About({
  chapter,
  text,
  onRename,
}: {
  chapter: ReviewChapter;
  text: ReviewBlock[] | null;
  onRename: (title: string) => void;
}) {
  const { t } = useTranslation();
  const start = text?.slice(0, START_BLOCKS);
  return (
    <section className={styles.about}>
      <TextField
        label={t("import.chapterTitle")}
        placeholder={t("import.untitled")}
        maxLength={300}
        autoComplete="off"
        value={chapter.title ?? ""}
        onChange={onRename}
      />
      {start && (
        <div className={styles.start}>
          <h2>{t("import.startsLike")}</h2>
          {start.length === 0 ? (
            <p>{t("import.noText")}</p>
          ) : (
            <div className={styles.text}>
              {start.map((block) => (
                <p key={`${block.part}-${block.block}`} data-media={block.text === "" || undefined}>
                  {block.text || t("import.picture")}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** Asks for the paragraph where the new chapter begins. */
function Divide({
  name,
  text,
  onClose,
  onDivide,
}: {
  name: string;
  text: ReviewBlock[];
  onClose: () => void;
  onDivide: (at: number) => void;
}) {
  const { t } = useTranslation();
  const group = useId();
  const [at, setAt] = useState<number | null>(null);
  return (
    <Dialog
      title={t("import.divideTitle", { name })}
      text={text.length < 2 ? t("import.cannotDivide") : t("import.divideText")}
      onClose={onClose}
      wide
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("import.cancel")}
          </Button>
          <Button variant="primary" disabled={at === null} onClick={() => at !== null && onDivide(at)}>
            {t("import.divideHere")}
          </Button>
        </>
      }
    >
      {text.length > 1 && (
        <div className={styles.paragraphs} role="radiogroup" aria-label={t("import.divideText")}>
          {text.map((block, index) =>
            index === 0 ? (
              <p key={`${block.part}-${block.block}`}>{block.text || t("import.picture")}</p>
            ) : (
              <label
                key={`${block.part}-${block.block}`}
                data-heading={block.type === "heading" || undefined}
              >
                <input type="radio" name={group} checked={at === index} onChange={() => setAt(index)} />
                <span>{block.text || t("import.picture")}</span>
              </label>
            ),
          )}
        </div>
      )}
    </Dialog>
  );
}
