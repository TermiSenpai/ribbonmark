import type { ImportSummary, ImportUnit, ReadChapter } from "@app/api-contract";
import type { TFunction } from "i18next";
import { codeText } from "../i18n.ts";
import type { Review } from "../importing/review.ts";
import type { SentRow } from "../importing/sender.ts";
import type { StepId } from "../importing/steps.ts";
import { wordsText } from "./creations.ts";
import { sizeText } from "./files.ts";

/** Why something could not be done, in one sentence. */
export function reasonText(code: string | null, t: TFunction): string {
  if (code?.startsWith("extension.")) return codeText(t, code);
  const reasons = t("import.reason", { returnObjects: true }) as Record<string, string>;
  return reasons[code ?? "other"] ?? reasons.other!;
}

/** The steps that there are for what has been chosen. */
export function stepsOf(review: Review | null, t: TFunction): { id: StepId; label: string }[] {
  const destination = review?.destination ?? "new";
  return [
    { id: "files", label: t("import.stepFiles") },
    { id: "destination", label: t("import.stepDestination") },
    ...(destination === "each" ? [] : [{ id: "chapters" as const, label: t("import.stepChapters") }]),
    // What is added to a work or takes its place keeps the data of that work.
    ...(destination === "new" ? [{ id: "data" as const, label: t("import.stepData") }] : []),
  ];
}

export function sentText({ size, files, state, error, isFolder }: SentRow, language: string, t: TFunction) {
  const bytes = sizeText(size, language);
  const detail = isFolder
    ? t("import.folder", { files: t("import.files", { count: files }), size: bytes })
    : bytes;
  return state === "failed"
    ? t("import.failed", { detail, reason: reasonText(error, t) })
    : t(`import.${state}`, { detail });
}

type Counted = Pick<ReadChapter, "words" | "media">;

/** What some chapters have, the words first. Pages of pictures do not say that they have no words. */
export function countTexts(chapters: readonly Counted[], language: string, t: TFunction): string[] {
  const words = chapters.reduce((sum, chapter) => sum + chapter.words, 0);
  const media = (["images", "animations", "videos", "audios"] as const).flatMap((kind) => {
    const count = chapters.reduce((sum, chapter) => sum + chapter.media[kind], 0);
    return count > 0 ? [t(`media.${kind}`, { count })] : [];
  });
  return [...(words > 0 ? [wordsText(words, language, t)] : []), ...media];
}

export function unitText(unit: ImportUnit, language: string, t: TFunction): string {
  if (unit.error) return reasonText(unit.error, t);
  return t("import.unitDetail", {
    chapters: t("work.chapters", { count: unit.chapters.length }),
    words: countTexts(unit.chapters, language, t)[0] ?? wordsText(0, language, t),
  });
}

/** The file, or the first of them and how many more. */
export function importName({ name, others }: Pick<ImportSummary, "name" | "others">, t: TFunction): string {
  if (!name) return t("import.noName");
  return others > 0 ? t("import.nameMore", { name, count: others }) : name;
}

/** What it left in the library, when it was only one work. */
export const doneText = ({ title, chapters, firstAdded }: ImportSummary["works"][number], t: TFunction) =>
  firstAdded ? t("import.doneAdded", { title, count: chapters }) : t("import.doneOne", { title });

/** How an import is, for the list of the recent ones, and since when. */
export const importText = (item: ImportSummary, when: string, t: TFunction) =>
  // The reasons are whole sentences.
  `${stateText(item, t).replace(/\.$/, "")}, ${when}`;

function stateText({ state, error, works, files }: ImportSummary, t: TFunction): string {
  switch (state) {
    case "receiving":
      return `${t("import.recentReceiving")}, ${t("import.files", { count: files })}`;
    case "fetching":
      return t("import.recentFetching");
    case "reading":
      return t("import.recentReading");
    case "ready":
      return t("import.recentReady");
    case "saving":
      return t("import.recentSaving");
    case "failed":
      return reasonText(error, t);
    case "done":
      return works.length === 1
        ? doneText(works[0]!, t)
        : t("import.recentDone", { works: t("library.works", { count: works.length }) });
  }
}
