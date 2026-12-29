import type { ImportUnit } from "@app/api-contract";
import { Button, Checkbox, ListRows, Notice, OptionCards, SelectField } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { BookPlus, Combine, FileText, FileX, LibraryBig, ListEnd, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { queries } from "../api.ts";
import { unitText } from "../connectors/imports.ts";
import {
  type Destination,
  destinationsOf,
  includedUnits,
  type UnitChoice,
  withChapters,
  withDestination,
} from "../importing/review.ts";
import { LibraryField } from "../library/library-field.tsx";
import styles from "./import.module.css";
import { ImportStep, type ReviewStep } from "./import-step.tsx";

/** Whether the files are a work, several, or part of one that is already there. */
export function ImportDestination({ detail, kept, isBusy, go, finish }: ReviewStep) {
  const { t, i18n } = useTranslation();
  const { units } = detail;
  const { review, change } = kept;
  const { data: works = [] } = useQuery(queries.works);
  const { data: drafts = [] } = useQuery(queries.creations);
  const readable = units.filter(({ error }) => error === null);
  const isMany = readable.length > 1;
  const [duplicate] = readable[0]?.duplicates ?? [];
  const included = includedUnits(review, units);

  // The ones that are read from a folder are changed there.
  const own = new Map(
    [...works.filter(({ written }) => written), ...drafts].map((work) => [work.id, work.title] as const),
  );
  const targets = [...own].sort(([, one], [, other]) => one.localeCompare(other, i18n.language));
  const target = useQuery({
    ...queries.manuscript(review.workId ?? ""),
    enabled: review.destination === "add" && review.workId !== null,
  });
  const last = target.data?.chapters.at(-1);

  const choose = (destination: Destination) => {
    const workId =
      destination === "replace"
        ? (readable[0]?.duplicates.find(({ replaceable }) => replaceable)?.workId ?? null)
        : null;
    change(withDestination(review, units, destination, workId));
  };
  const choiceOf = (index: number): UnitChoice => review.units[index] ?? "new";
  const setUnit = (index: number, choice: UnitChoice) =>
    change(withChapters({ ...review, units: { ...review.units, [index]: choice } }, units));
  const next = () => {
    if (review.destination === "each") return finish(null);
    if (review.destination === "add")
      change({ ...review, next: last ? Math.floor(Number(last.number)) + 1 : 1 });
    go("chapters");
  };

  const cards: Record<Destination, { title: string; text: string; icon: ReactNode }> = {
    each: { title: t("import.each"), text: t("import.eachText"), icon: <LibraryBig aria-hidden /> },
    replace: { title: t("import.replace"), text: t("import.replaceText"), icon: <RefreshCw aria-hidden /> },
    new: isMany
      ? { title: t("import.together"), text: t("import.togetherText"), icon: <Combine aria-hidden /> }
      : duplicate
        ? { title: t("import.another"), text: t("import.anotherText"), icon: <BookPlus aria-hidden /> }
        : { title: t("import.new"), text: t("import.newText"), icon: <BookPlus aria-hidden /> },
    add: { title: t("import.add"), text: t("import.addText"), icon: <ListEnd aria-hidden /> },
  };
  const options = destinationsOf(units).filter((id) => id !== "add" || targets.length > 0);
  const isReady = included.length > 0 && (review.destination !== "add" || target.data !== undefined);

  return (
    <ImportStep
      importId={detail.id}
      title={t(isMany ? "import.whereMany" : "import.whereOne")}
      text={t("import.source", {
        name: units.length > 1 ? t("import.files", { count: units.length }) : (units[0]?.name ?? ""),
        chapters: t("work.chapters", { count: detail.chapters }),
      })}
      step="destination"
      review={review}
      footer={
        <Button variant="primary" disabled={!isReady || isBusy} onClick={next}>
          {review.destination === "each"
            ? t("import.importWorks", { count: included.length })
            : t("import.toChapters")}
        </Button>
      }
    >
      {!isMany && duplicate && (
        <Notice>
          {t(options.includes("replace") ? "import.already" : "import.alreadyLinked", {
            title: duplicate.title,
          })}
        </Notice>
      )}
      <OptionCards
        label={t(isMany ? "import.whereMany" : "import.whereOne")}
        items={options.map((id) => ({
          id,
          ...cards[id],
          selected: review.destination === id,
          onSelect: () => choose(id),
        }))}
      />
      {review.destination === "add" && (
        <div className={styles.field}>
          <SelectField
            label={t("import.addTo")}
            value={review.workId ?? ""}
            options={[
              { value: "", label: t("import.chooseWork") },
              ...targets.map(([value, label]) => ({ value, label })),
            ]}
            onChange={(workId) => change({ ...review, workId: workId || null })}
          />
        </div>
      )}
      {(review.destination === "each" || review.destination === "new") && (
        <div className={styles.field}>
          <LibraryField value={review.libraryId} onChange={(libraryId) => change({ ...review, libraryId })} />
        </div>
      )}
      <section aria-label={t("import.found")}>
        <ListRows
          rows={units.map((unit, index) => ({
            id: `${index}`,
            icon: unit.error ? <FileX size="1.25rem" aria-hidden /> : <FileText size="1.25rem" aria-hidden />,
            title: isMany || unit.error ? unit.name : (unit.work.title ?? unit.name),
            detail:
              unit.duplicates.length > 0 && isMany
                ? t("import.unitExists", { detail: unitText(unit, i18n.language, t) })
                : unitText(unit, i18n.language, t),
            ...(isMany && !unit.error
              ? {
                  lead: (
                    <Checkbox
                      label={t("import.includeUnit", { name: unit.name })}
                      checked={choiceOf(index) !== "skip"}
                      onChange={(isIn) =>
                        setUnit(index, isIn ? (canReplace(unit) ? "replace" : "new") : "skip")
                      }
                    />
                  ),
                  aside: review.destination === "each" && canReplace(unit) && choiceOf(index) !== "skip" && (
                    <SelectField
                      label={t("import.unitChoice", { name: unit.name })}
                      hideLabel
                      value={choiceOf(index)}
                      options={[
                        { value: "replace", label: t("import.choiceReplace") },
                        { value: "new", label: t("import.choiceNew") },
                      ]}
                      onChange={(choice) => setUnit(index, choice)}
                    />
                  ),
                }
              : {}),
          }))}
        />
      </section>
    </ImportStep>
  );
}

const canReplace = ({ duplicates }: ImportUnit) => duplicates.some(({ replaceable }) => replaceable);
