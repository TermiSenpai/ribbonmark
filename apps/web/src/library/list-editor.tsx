import type { List, WorkFilter, WorkSummary } from "@app/api-contract";
import { Button, Dialog, SwitchRow, TextField } from "@app/ui";
import { type FormEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, refreshLists } from "../api.ts";
import { newId } from "../reading/notes.ts";
import { FilterForm } from "./filter-form.tsx";
import styles from "./list-editor.module.css";
import { useWorkActions } from "./work-actions.tsx";

/** Name of a list and, if it fills itself, what its works have to meet. */
export function ListEditor({
  works,
  list,
  rules: initial,
  onClose,
  onSaved,
}: {
  works: readonly WorkSummary[];
  /** The one being changed. Without it, a new one is created. */
  list?: List;
  rules?: WorkFilter;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { run } = useWorkActions();
  const form = useId();
  const [name, setName] = useState(list?.name ?? "");
  const [isAutomatic, setAutomatic] = useState(Boolean(list?.rules ?? initial));
  const [rules, setRules] = useState<WorkFilter>(list?.rules ?? initial ?? {});
  const [wasSent, setSent] = useState(false);
  const needsRules = isAutomatic && Object.keys(rules).length === 0;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSent(true);
    if (!name.trim() || needsRules) return;
    const id = list?.id ?? newId();
    if (!(await run(() => api.saveList(id, { name, rules: isAutomatic ? rules : null }), refreshLists)))
      return;
    onClose();
    onSaved?.(id);
  };

  return (
    <Dialog
      title={t(list ? "lists.editTitle" : "lists.createTitle")}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("actions.cancel")}
          </Button>
          <Button variant="primary" type="submit" form={form}>
            {t(list ? "lists.saveChanges" : "lists.create")}
          </Button>
        </>
      }
    >
      <form id={form} className={styles.form} onSubmit={save} noValidate>
        <TextField
          label={t("actions.name")}
          maxLength={80}
          required
          value={name}
          error={wasSent && !name.trim() ? t("lists.needsName") : undefined}
          onChange={setName}
        />
        {/* Works put by hand would be lost, so the kind of a list is chosen when creating it. */}
        {!list && (
          <SwitchRow
            label={t("lists.fills")}
            text={t("lists.fillsText")}
            checked={isAutomatic}
            onChange={setAutomatic}
          />
        )}
        {isAutomatic && <FilterForm works={works} filter={rules} onChange={setRules} />}
        {wasSent && needsRules && (
          <p className={styles.error} role="alert">
            {t("lists.needsRules")}
          </p>
        )}
      </form>
    </Dialog>
  );
}
