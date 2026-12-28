import type { Manuscript } from "@app/api-contract";
import { ApiError } from "@app/api-contract";
import { uploadAsset } from "@app/api-contract/upload";
import { workKinds, workStatuses } from "@app/content";
import { accepts, pickFiles } from "@app/editor";
import { Button, ButtonLink, Cover, PageHeader, SelectField, TextAreaField, TextField, Toast } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ImageUp } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, queries, refreshCreations } from "../api.ts";
import {
  type FormProblem,
  formOf,
  languageOptions,
  readForm,
  type WorkForm,
} from "../connectors/creations.ts";
import { coverOf } from "../connectors/library.ts";
import { kindText, statusText } from "../i18n.ts";
import { useWorkActions } from "../library/work-actions.tsx";
import { checkSize } from "../writing/file-limits.ts";
import styles from "./create-work.module.css";
import { Problem, problemCode } from "./problem.tsx";
import screens from "./screens.module.css";

export function CreateWorkScreen({ workId }: { workId: string }) {
  const { data, error, refetch } = useQuery(queries.manuscript(workId));
  if (error && !data) return <Problem code={problemCode(error)} onRetry={() => void refetch()} />;
  return data ? <WorkFields manuscript={data} /> : null;
}

/** Everything that is known about a work, for whoever writes it. */
function WorkFields({ manuscript }: { manuscript: Manuscript }) {
  const { t, i18n } = useTranslation();
  const { run } = useWorkActions();
  const navigate = useNavigate();
  const { id: workId, work } = manuscript;
  const [form, setForm] = useState<WorkForm>(() => formOf(work, i18n.language));
  const [problems, setProblems] = useState<FormProblem[]>([]);
  const [isBusy, setBusy] = useState(false);
  const { language } = i18n;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const read = readForm(form, work);
    setProblems(read.problems ?? []);
    if (read.problems) {
      const element = event.currentTarget as HTMLFormElement;
      requestAnimationFrame(() => element.querySelector<HTMLElement>("[aria-invalid]")?.focus());
      return;
    }
    setBusy(true);
    const isDone = await run(() => api.saveWorkData(workId, read.work), refreshCreations);
    setBusy(false);
    if (isDone) void navigate({ to: "/write/$workId", params: { workId } });
  };
  const set = <K extends keyof WorkForm>(name: K, value: WorkForm[K]) => {
    setForm((before) => ({ ...before, [name]: value }));
    setProblems((before) => before.filter((problem) => problem !== name));
  };
  const field = (name: Exclude<keyof WorkForm, "kind" | "status" | "synopsis" | "contentWarnings">) => ({
    label: t(`workForm.${name === "title" ? "workTitle" : name}`),
    value: form[name],
    autoComplete: "off",
    onChange: (value: string) => set(name, value),
  });

  return (
    <div className={screens.page}>
      <PageHeader
        title={t("workForm.title")}
        text={work.title}
        back={{ label: t("nav.back"), link: <Link to="/create" /> }}
      />
      <div className={styles.columns}>
        <CoverField manuscript={manuscript} />
        <form className={styles.form} onSubmit={save} noValidate>
          <div className={styles.pair}>
            <TextField
              {...field("title")}
              required
              maxLength={300}
              error={problems.includes("title") ? t("workForm.needsTitle") : undefined}
            />
            <TextField {...field("originalTitle")} maxLength={300} />
          </div>
          <TextField {...field("authors")} hint={t("workForm.commas")} />
          <TextAreaField
            label={t("workForm.synopsis")}
            maxLength={10_000}
            lang={form.language}
            value={form.synopsis}
            onChange={(value) => set("synopsis", value)}
          />
          <div className={styles.three}>
            <SelectField
              label={t("workForm.kind")}
              value={form.kind}
              options={workKinds.map((value) => ({ value, label: kindText(t, value) }))}
              onChange={(value) => set("kind", value)}
            />
            <SelectField
              label={t("workForm.status")}
              value={form.status}
              options={workStatuses.map((value) => ({ value, label: statusText(t, value) }))}
              onChange={(value) => set("status", value)}
            />
            <SelectField
              label={t("workForm.language")}
              value={form.language}
              options={languageOptions(language, form.language)}
              onChange={(value) => set("language", value)}
            />
          </div>
          <div className={styles.pair}>
            <TextField {...field("genres")} hint={t("workForm.commas")} />
            <TextField {...field("tags")} hint={t("workForm.commas")} />
          </div>
          <div className={styles.four}>
            <TextField {...field("series")} maxLength={300} />
            <TextField
              {...field("seriesNumber")}
              inputMode="decimal"
              error={problems.includes("seriesNumber") ? t("workForm.needsNumber") : undefined}
            />
            <TextField
              {...field("year")}
              inputMode="numeric"
              error={problems.includes("year") ? t("workForm.needsNumber") : undefined}
            />
            <TextField {...field("ageRating")} maxLength={300} />
          </div>
          <TextAreaField
            label={t("workForm.warnings")}
            hint={t("workForm.warningsHint")}
            rows={1}
            value={form.contentWarnings}
            onChange={(value) => set("contentWarnings", value)}
          />
          <div className={styles.actions}>
            <Button type="submit" variant="primary" disabled={isBusy}>
              {t("workForm.save")}
            </Button>
            <ButtonLink variant="ghost" link={<Link to="/write/$workId" params={{ workId }} />}>
              {t("workForm.cancel")}
            </ButtonLink>
          </div>
        </form>
      </div>
    </div>
  );
}

/** Changes at once, apart from the rest: a picture is not something to be typed again. */
function CoverField({ manuscript }: { manuscript: Manuscript }) {
  const { t } = useTranslation();
  const [isBusy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { id: workId, work, coverAssetId } = manuscript;

  const change = async (find: () => Promise<string | null>) => {
    setBusy(true);
    setProblem(null);
    try {
      await api.saveCover(workId, await find());
      await refreshCreations();
    } catch (error) {
      const code = problemCode(error);
      setProblem(
        code === "file.tooLarge"
          ? t("error.tooLarge")
          : code === "file.unsupported"
            ? t("error.unsupported")
            : t("actions.failed"),
      );
    } finally {
      setBusy(false);
    }
  };
  const choose = async () => {
    const [file] = await pickFiles(accepts.image, false);
    if (!file) return;
    await change(async () => {
      if (checkSize(file) !== null) throw new ApiError("file.tooLarge");
      const asset = await uploadAsset(workId, file);
      if (asset.kind !== "image") throw new ApiError("file.unsupported");
      return asset.src;
    });
  };

  return (
    <div className={styles.cover}>
      <span className={styles.picture}>
        <Cover
          {...coverOf({ ...work, coverAssetId })}
          alt={t("workForm.cover", { title: work.title })}
          sizes="14rem"
          eager
        />
      </span>
      <div className={styles.coverActions}>
        <Button disabled={isBusy} onClick={choose}>
          <ImageUp size={18} aria-hidden />
          {t(isBusy ? "workForm.uploading" : coverAssetId ? "workForm.changeCover" : "workForm.addCover")}
        </Button>
        {coverAssetId && (
          <Button variant="ghost" disabled={isBusy} onClick={() => void change(async () => null)}>
            {t("workForm.removeCover")}
          </Button>
        )}
      </div>
      {problem && (
        <Toast
          action={
            <Button variant="ghost" onClick={() => setProblem(null)}>
              {t("reader.dismiss")}
            </Button>
          }
        >
          {problem}
        </Toast>
      )}
    </div>
  );
}
