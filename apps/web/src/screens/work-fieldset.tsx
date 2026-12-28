import { readingDirections, readingProfiles, usualReading, workKinds, workStatuses } from "@app/content";
import { SelectField, TextAreaField, TextField } from "@app/ui";
import { useTranslation } from "react-i18next";
import { type FormProblem, languageOptions, type WorkForm } from "../connectors/creations.ts";
import { kindText, statusText } from "../i18n.ts";
import styles from "./create-work.module.css";

type OneLine = Exclude<
  keyof WorkForm,
  "kind" | "readingProfile" | "readingDirection" | "status" | "synopsis" | "contentWarnings"
>;

/** Every field of a work, for the forms where it is written. */
export function WorkFieldset({
  form,
  problems,
  onChange,
}: {
  form: WorkForm;
  problems: readonly FormProblem[];
  onChange: (changes: Partial<WorkForm>) => void;
}) {
  const { t, i18n } = useTranslation();
  const { language } = i18n;
  const field = (name: OneLine) => ({
    label: t(`workForm.${name === "title" ? "workTitle" : name}`),
    value: form[name],
    autoComplete: "off",
    onChange: (value: string) => onChange({ [name]: value }),
  });
  return (
    <>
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
        onChange={(synopsis) => onChange({ synopsis })}
      />
      <div className={styles.three}>
        <SelectField
          label={t("workForm.kind")}
          value={form.kind}
          options={workKinds.map((value) => ({ value, label: kindText(t, value) }))}
          onChange={(kind) => onChange({ kind, ...usualReading(kind) })}
        />
        <SelectField
          label={t("workForm.status")}
          value={form.status}
          options={workStatuses.map((value) => ({ value, label: statusText(t, value) }))}
          onChange={(status) => onChange({ status })}
        />
        <SelectField
          label={t("workForm.language")}
          value={form.language}
          options={languageOptions(language, form.language)}
          onChange={(language) => onChange({ language })}
        />
      </div>
      <div className={styles.pair}>
        <SelectField
          label={t("workForm.reading")}
          value={form.readingProfile}
          options={readingProfiles.map((value) => ({ value, label: t(`profile.${value}`) }))}
          onChange={(readingProfile) => onChange({ readingProfile })}
        />
        {(form.readingProfile === "paged" || form.readingProfile === "fixed") && (
          <SelectField
            label={t("workForm.direction")}
            value={form.readingDirection}
            options={readingDirections.map((value) => ({ value, label: t(`direction.${value}`) }))}
            onChange={(readingDirection) => onChange({ readingDirection })}
          />
        )}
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
        onChange={(contentWarnings) => onChange({ contentWarnings })}
      />
    </>
  );
}
