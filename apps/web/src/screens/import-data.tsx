import { ApiError, importCoverUrl } from "@app/api-contract";
import { uploadImportCover } from "@app/api-contract/upload";
import { Button, Cover } from "@app/ui";
import { ImageUp } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { type FormProblem, readForm, type WorkForm } from "../connectors/creations.ts";
import { reasonText } from "../connectors/imports.ts";
import { type ChosenCover, dataOf } from "../importing/review.ts";
import { checkSize } from "../writing/file-limits.ts";
import form from "./create-work.module.css";
import { ImportStep, type ReviewStep } from "./import-step.tsx";
import { problemCode } from "./problem.tsx";
import { WorkFieldset } from "./work-fieldset.tsx";

/** The last step: the cover and the data that the file brought, before the work is in the library. */
export function ImportData({ detail, kept, isBusy, go, finish }: ReviewStep) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [fresh] = useState(kept.fresh);
  const draft = kept.draft ?? fresh;
  const [problems, setProblems] = useState<FormProblem[]>([]);

  const set = <K extends keyof WorkForm>(name: K, value: WorkForm[K]) => {
    kept.changeDraft({ ...draft, form: { ...draft.form, [name]: value } });
    setProblems((before) => before.filter((problem) => problem !== name));
  };
  const submit = (element: HTMLFormElement) => {
    const read = readForm(draft.form, dataOf(kept.review, detail.units, i18n.language).work);
    setProblems(read.problems ?? []);
    if (read.work) return finish({ work: read.work, cover: draft.cover });
    requestAnimationFrame(() => element.querySelector<HTMLElement>("[aria-invalid]")?.focus());
  };

  return (
    <ImportStep
      importId={detail.id}
      title={t("import.dataTitle")}
      text={t("import.dataText")}
      step="data"
      review={kept.review}
      footer={
        <>
          <Button onClick={() => go("chapters")}>{t("import.back")}</Button>
          <Button variant="primary" type="submit" form={id} disabled={isBusy}>
            {t("import.finish")}
          </Button>
        </>
      }
    >
      <div className={form.columns}>
        <ChooseCover
          importId={detail.id}
          title={draft.form.title}
          authors={draft.form.authors}
          cover={draft.cover}
          original={dataOf(kept.review, detail.units, i18n.language).cover}
          onChange={(cover) => kept.changeDraft({ ...draft, cover })}
        />
        <form
          id={id}
          className={form.form}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            submit(event.currentTarget);
          }}
        >
          <WorkFieldset form={draft.form} problems={problems} onChange={set} />
        </form>
      </div>
    </ImportStep>
  );
}

function ChooseCover({
  importId,
  title,
  authors,
  cover,
  original,
  onChange,
}: {
  importId: string;
  title: string;
  authors: string;
  cover: ChosenCover;
  /** The one of the files, to go back to it. */
  original: ChosenCover;
  onChange: (cover: ChosenCover) => void;
}) {
  const { t } = useTranslation();
  const [sent, setSent] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => () => void (sent && URL.revokeObjectURL(sent)), [sent]);
  const src = cover === "sent" ? sent : cover ? importCoverUrl(importId, cover.unit) : null;

  const choose = async () => {
    const file = await choosePicture();
    if (!file) return;
    setBusy(true);
    setProblem(null);
    try {
      if (checkSize(file) !== null) throw new ApiError("file.tooLarge");
      await uploadImportCover(importId, file);
      setSent(URL.createObjectURL(file));
      onChange("sent");
    } catch (error) {
      setProblem(reasonText(problemCode(error), t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={form.cover}>
      <span className={form.picture}>
        <Cover
          title={title}
          authors={authors || undefined}
          src={src ?? undefined}
          alt={t("workForm.cover", { title })}
          eager
        />
      </span>
      <div className={form.coverActions}>
        <Button disabled={isBusy} onClick={() => void choose()}>
          <ImageUp size={18} aria-hidden />
          {t(isBusy ? "workForm.uploading" : cover ? "workForm.changeCover" : "workForm.addCover")}
        </Button>
        {cover ? (
          <Button variant="ghost" disabled={isBusy} onClick={() => onChange(null)}>
            {t("workForm.removeCover")}
          </Button>
        ) : (
          original && (
            <Button variant="ghost" disabled={isBusy} onClick={() => onChange(original)}>
              {t("import.fileCover")}
            </Button>
          )
        )}
        {problem && <p role="alert">{problem}</p>}
      </div>
    </div>
  );
}

function choosePicture(): Promise<File | undefined> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.addEventListener("change", () => resolve(input.files?.[0]));
    input.addEventListener("cancel", () => resolve(undefined));
    input.click();
  });
}
