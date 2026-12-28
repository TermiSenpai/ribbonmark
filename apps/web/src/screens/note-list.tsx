import type { Annotation } from "@app/api-contract";
import { Button, NoteGrid, Toast } from "@app/ui";
import { Link } from "@tanstack/react-router";
import { type ReactElement, type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { isPlaced } from "../connectors/notes.ts";
import type { Notes } from "../reading/use-notes.ts";
import { NoteItem } from "./note-item.tsx";
import styles from "./notes.module.css";

const UNDO_MS = 10_000;

/** Lets a deleted note come back for a few seconds. */
export function useNoteRemoval({ save, remove }: Pick<Notes, "save" | "remove">) {
  const { t } = useTranslation();
  const [removed, setRemoved] = useState<Annotation | null>(null);
  useEffect(() => {
    if (!removed) return;
    const timer = window.setTimeout(() => setRemoved(null), UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [removed]);
  return {
    onRemove: (note: Annotation) => {
      remove(note.id);
      setRemoved(note);
    },
    toast: removed && (
      <Toast
        action={
          <Button
            variant="ghost"
            onClick={() => {
              save(removed);
              setRemoved(null);
            }}
          >
            {t("notes.undo")}
          </Button>
        }
      >
        {t(removed.kind === "bookmark" ? "notes.bookmarkRemoved" : "notes.removed")}
      </Toast>
    ),
  };
}

/** Notes with their place first, and apart the ones whose text is gone. */
export function NoteList({
  notes,
  store,
  onRemove,
  source,
  linkTo,
  narrow = false,
  editing,
  onEdit,
}: {
  notes: readonly Annotation[];
  store: Notes;
  onRemove: (note: Annotation) => void;
  source?: (note: Annotation) => string;
  /** How to get to the text, when it is not with a link to its chapter. */
  linkTo?: (note: Annotation) => ReactElement<{ className?: string; children?: ReactNode }>;
  narrow?: boolean;
  editing: string | null;
  onEdit: (id: string | null) => void;
}) {
  const { t } = useTranslation();
  const items = (list: readonly Annotation[]) =>
    list.map((note) => (
      <li key={note.id}>
        <NoteItem
          note={note}
          {...(source ? { source: source(note) } : {})}
          link={
            linkTo?.(note) ?? (
              <Link to="/read/$chapterId" params={{ chapterId: note.chapterId }} search={{ note: note.id }} />
            )
          }
          isEditing={editing === note.id}
          onEdit={onEdit}
          onSave={store.save}
          onRemove={onRemove}
        />
      </li>
    ));
  const placed = notes.filter(isPlaced);
  const lost = notes.filter((note) => !isPlaced(note));
  const highlights = placed.filter((note) => note.kind === "highlight");
  const bookmarks = placed.filter((note) => note.kind === "bookmark");

  return (
    <div className={styles.list}>
      {narrow ? (
        placed.length > 0 && <NoteGrid narrow>{items(placed)}</NoteGrid>
      ) : (
        <>
          {highlights.length > 0 && <NoteGrid>{items(highlights)}</NoteGrid>}
          {bookmarks.length > 0 && (
            <section className={styles.group}>
              <h2>{t("notes.bookmarks")}</h2>
              <ul>{items(bookmarks)}</ul>
            </section>
          )}
        </>
      )}
      {lost.length > 0 && (
        <section className={styles.group}>
          <h2>{t("notes.lost")}</h2>
          <p>{t("notes.lostText")}</p>
          <NoteGrid narrow={narrow}>{items(lost)}</NoteGrid>
        </section>
      )}
    </div>
  );
}
