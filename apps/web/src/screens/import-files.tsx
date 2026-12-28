import type { Received } from "@app/api-contract";
import { Button, DropZone, IconButton, ListRows, ProgressBar } from "@app/ui";
import { useNavigate } from "@tanstack/react-router";
import { FileText, FileUp, FolderOpen, RotateCcw, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { api, queries, queryClient, refreshImports } from "../api.ts";
import { sentText } from "../connectors/imports.ts";
import { canChooseFolders, chooseFiles, droppedFiles } from "../importing/chosen-files.ts";
import { withoutNoise } from "../importing/review.ts";
import type { ChosenFile, FileSender, SentRow } from "../importing/sender.ts";
import { senderFor } from "../importing/senders.ts";
import { useMedia } from "../library/use-media.ts";
import { useWorkActions } from "../library/work-actions.tsx";
import styles from "./import.module.css";
import { ImportStep } from "./import-step.tsx";

const NOTHING: SentRow[] = [];
const noSubscription = () => () => undefined;

/** The first step: they are sent as soon as they are chosen. */
export function ImportFiles({ importId, received }: { importId?: string; received: Received[] }) {
  const { t, i18n } = useTranslation();
  const { run } = useWorkActions();
  const navigate = useNavigate();
  const isTouch = useMedia("(pointer: coarse)");
  const [isBusy, setBusy] = useState(false);
  const sender: FileSender | null = importId ? senderFor(importId) : null;
  const sent = useSyncExternalStore(sender?.subscribe ?? noSubscription, () => sender?.rows() ?? NOTHING);
  const rows: SentRow[] = [
    // The ones of another visit, that are only in the server.
    ...received
      .filter(({ name }) => !sent.some((row) => row.name === name))
      .map(({ name, files, size }) => ({
        name,
        files,
        size,
        state: "sent" as const,
        progress: 1,
        error: null,
        isFolder: files > 1,
      })),
    ...sent,
  ];
  const isReady = rows.length > 0 && rows.every(({ state }) => state === "sent");

  // Closing the page would leave them halfway.
  const isSending = sent.some(({ state }) => state === "sending" || state === "waiting");
  useEffect(() => {
    if (!isSending) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isSending]);

  const add = async (chosen: ChosenFile[]) => {
    const files = withoutNoise(chosen);
    if (files.length === 0) return;
    if (sender) return sender.add(files);
    await run(async () => {
      const { id } = await api.createImport();
      senderFor(id).add(files);
      await navigate({ to: "/create/import/$importId", params: { importId: id }, replace: true });
    }, refreshImports);
  };
  const takeOut = (name: string) =>
    run(
      () =>
        sent.some((row) => row.name === name) ? sender!.takeOut(name) : api.removeImportFile(importId!, name),
      () => queryClient.invalidateQueries({ queryKey: queries.import(importId!).queryKey }),
    );
  const read = async () => {
    setBusy(true);
    await run(() => api.readImport(importId!), refreshImports);
    setBusy(false);
  };

  return (
    <ImportStep
      importId={importId}
      title={t("import.filesTitle")}
      text={t("import.filesText")}
      step="files"
      review={null}
      footer={
        <Button variant="primary" disabled={!isReady || isBusy} onClick={() => void read()}>
          {t("import.read")}
        </Button>
      }
    >
      <DropZone
        icon={<FileUp size="2rem" aria-hidden />}
        title={t(isTouch ? "import.dropPhone" : "import.drop")}
        dropTitle={t("import.dropNow")}
        onDrop={(data) => void droppedFiles(data).then(add)}
        actions={
          <>
            <Button onClick={() => void chooseFiles("files").then(add)}>
              <FileText size="1.125rem" aria-hidden />
              {t("import.chooseFiles")}
            </Button>
            {canChooseFolders() && (
              <Button onClick={() => void chooseFiles("folder").then(add)}>
                <FolderOpen size="1.125rem" aria-hidden />
                {t("import.chooseFolder")}
              </Button>
            )}
          </>
        }
      />
      {rows.length > 0 && (
        <section aria-label={t("import.chosen")}>
          <ListRows
            rows={rows.map((row) => ({
              id: row.name,
              icon: row.isFolder ? (
                <FolderOpen size="1.25rem" aria-hidden />
              ) : (
                <FileText size="1.25rem" aria-hidden />
              ),
              title: row.name,
              detail: sentText(row, i18n.language, t),
              aside: (
                <span className={styles.rowActions}>
                  {row.state === "sending" && (
                    <span className={styles.rowProgress}>
                      <ProgressBar
                        value={row.progress}
                        label={t("import.sendingLabel", { name: row.name })}
                      />
                    </span>
                  )}
                  {row.state === "failed" && row.error !== "file.tooLarge" && (
                    <IconButton label={t("import.retry")} onClick={() => sender?.retry(row.name)}>
                      <RotateCcw size="1.25rem" aria-hidden />
                    </IconButton>
                  )}
                  <IconButton
                    label={t("import.remove", { name: row.name })}
                    onClick={() => void takeOut(row.name)}
                  >
                    <X size="1.25rem" aria-hidden />
                  </IconButton>
                </span>
              ),
            }))}
          />
        </section>
      )}
    </ImportStep>
  );
}
