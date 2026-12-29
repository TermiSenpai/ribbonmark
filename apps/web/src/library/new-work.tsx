import { type WorkKind, workKinds } from "@app/content";
import { Button, Dialog, SelectField, TextField } from "@app/ui";
import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, refreshCreations } from "../api.ts";
import { languageOptions, namesIn } from "../connectors/creations.ts";
import { kindText } from "../i18n.ts";
import { LibraryField } from "./library-field.tsx";
import styles from "./list-editor.module.css";
import { useWorkActions } from "./work-actions.tsx";

/** The little that is needed to begin to write. The rest can wait. */
export function NewWork({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { run } = useWorkActions();
  const navigate = useNavigate();
  const form = useId();
  const [title, setTitle] = useState("");
  const [authors, setAuthors] = useState("");
  const [kind, setKind] = useState<WorkKind>("novel");
  const [language, setLanguage] = useState(i18n.language);
  const [libraryId, setLibraryId] = useState<string>();
  const [wasSent, setSent] = useState(false);
  const [isBusy, setBusy] = useState(false);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setSent(true);
    if (!title.trim() || isBusy) return;
    setBusy(true);
    let created: { id: string; chapterId: string } | undefined;
    await run(async () => {
      created = await api.createWork({
        title,
        kind,
        language,
        authors: namesIn(authors),
        ...(libraryId !== undefined && { libraryId }),
      });
    }, refreshCreations);
    setBusy(false);
    if (!created) return;
    onClose();
    const params = { workId: created.id, chapterId: created.chapterId };
    void navigate({ to: "/write/$workId/$chapterId", params });
  };

  return (
    <Dialog
      title={t("create.newTitle")}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("actions.cancel")}
          </Button>
          <Button variant="primary" type="submit" form={form}>
            {t("create.start")}
          </Button>
        </>
      }
    >
      <form id={form} className={styles.form} onSubmit={create} noValidate>
        <TextField
          label={t("create.workTitle")}
          maxLength={300}
          required
          autoComplete="off"
          value={title}
          error={wasSent && !title.trim() ? t("create.needsTitle") : undefined}
          onChange={setTitle}
        />
        <TextField
          label={t("create.authors")}
          hint={t("create.authorsHint")}
          autoComplete="off"
          value={authors}
          onChange={setAuthors}
        />
        <div className={styles.pair}>
          <SelectField
            label={t("create.kind")}
            value={kind}
            options={workKinds.map((value) => ({ value, label: kindText(t, value) }))}
            onChange={setKind}
          />
          <SelectField
            label={t("create.language")}
            value={language}
            options={languageOptions(i18n.language, language)}
            onChange={setLanguage}
          />
        </div>
        <LibraryField value={libraryId} onChange={setLibraryId} />
      </form>
    </Dialog>
  );
}
