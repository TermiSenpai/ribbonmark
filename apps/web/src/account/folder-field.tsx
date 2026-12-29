import { Button, Dialog, FieldWithButton, TextField } from "@app/ui";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { queries } from "../api.ts";
import { FolderRows } from "../library/folder-rows.tsx";
import styles from "./folder-field.module.css";

/** A folder of the server, written or looked for. */
export function FolderField({ value, onChange }: { value: string; onChange: (path: string) => void }) {
  const { t } = useTranslation();
  const [isChoosing, setChoosing] = useState(false);
  return (
    <>
      <FieldWithButton button={<Button onClick={() => setChoosing(true)}>{t("setup.choose")}</Button>}>
        <TextField
          label={t("setup.path")}
          hint={t("setup.pathHint")}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={value}
          onChange={onChange}
        />
      </FieldWithButton>
      {isChoosing && (
        <FolderDialog
          onClose={() => setChoosing(false)}
          onChoose={(path) => {
            onChange(path);
            setChoosing(false);
          }}
        />
      )}
    </>
  );
}

function FolderDialog({ onClose, onChoose }: { onClose: () => void; onChoose: (path: string) => void }) {
  const { t } = useTranslation();
  const [path, setPath] = useState<string | null>(null);
  const { data: listing, error } = useQuery({
    ...queries.folders(path ?? undefined),
    placeholderData: keepPreviousData,
  });
  const folders = useRef<HTMLDivElement>(null);
  const here = listing?.path;
  // The row that was pressed is not there any more, so the keyboard goes on from the start of the new ones.
  useEffect(() => {
    if (here === undefined || !folders.current) return;
    folders.current.scrollTop = 0;
    folders.current.focus({ preventScroll: true });
  }, [here]);
  return (
    <Dialog
      title={t("setup.chooseTitle")}
      text={here ?? t("folder.start")}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("actions.cancel")}
          </Button>
          <Button variant="primary" disabled={!here} onClick={() => onChoose(here ?? "")}>
            {t("setup.useFolder")}
          </Button>
        </>
      }
    >
      {error && <p role="alert">{t("folder.notFound")}</p>}
      <div ref={folders} className={styles.folders} tabIndex={-1}>
        {listing && <FolderRows listing={listing} onOpen={setPath} />}
        {here && listing?.folders.length === 0 && <p>{t("folder.noFolders")}</p>}
      </div>
    </Dialog>
  );
}
