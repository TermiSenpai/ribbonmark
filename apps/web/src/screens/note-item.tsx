import type { Annotation } from "@app/api-contract";
import { formatTimeAgo } from "@app/i18n";
import { BookmarkRow, NoteCard, NoteEditor } from "@app/ui";
import { type ReactElement, type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { colorOptions, isPlaced } from "../connectors/notes.ts";
import type { Notes } from "../reading/use-notes.ts";

const SAVE_DELAY_MS = 600;
const MAX_LENGTH = 10_000;

export type NoteItemProps = {
  note: Annotation;
  /** Where it is from, for lists with more than one chapter. */
  source?: string;
  link: ReactElement<{ className?: string; children?: ReactNode }>;
  isEditing: boolean;
  onEdit: (id: string | null) => void;
  onSave: Notes["save"];
  onRemove: (note: Annotation) => void;
};

/** A highlight or a bookmark, the same in the reader, the page of the work and the list of notes. */
export function NoteItem({ note, source, link, isEditing, onEdit, onSave, onRemove }: NoteItemProps) {
  const { t, i18n } = useTranslation();
  const age = formatTimeAgo(new Date(note.createdAt), i18n.language, t);
  const place = isPlaced(note) ? link : undefined;
  if (note.kind === "bookmark") {
    return (
      <BookmarkRow
        title={source}
        quote={note.anchor.quote || t("notes.image")}
        meta={source ? age : undefined}
        link={place}
        removeLabel={t("reader.removeBookmark")}
        onRemove={() => onRemove(note)}
      />
    );
  }
  return (
    <NoteCard
      color={note.color ?? "yellow"}
      quote={note.anchor.quote}
      note={note.note}
      source={source ?? age}
      link={place}
      labels={{ edit: t(note.note ? "notes.edit" : "notes.add"), remove: t("notes.remove") }}
      onEdit={() => onEdit(note.id)}
      onRemove={() => onRemove(note)}
      editor={
        isEditing && (
          <Editor note={note} onSave={onSave} onRemove={() => onRemove(note)} onDone={() => onEdit(null)} />
        )
      }
    />
  );
}

/** Saves by itself while writing, and once more when it is closed in any way. */
function Editor({
  note,
  onSave,
  onRemove,
  onDone,
}: {
  note: Annotation;
  onSave: Notes["save"];
  onRemove: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(note.note);
  const field = useRef<HTMLTextAreaElement>(null);
  const latest = useRef({ note, text, onSave });
  latest.current = { note, text, onSave };
  const timer = useRef(0);

  useEffect(() => {
    // The panel it opens in takes the focus first.
    const frame = requestAnimationFrame(() => {
      const { current } = field;
      current?.focus({ preventScroll: true });
      current?.setSelectionRange(current.value.length, current.value.length);
      current?.scrollIntoView({ block: "nearest" });
    });
    const flush = (options?: { keepalive?: boolean }) => {
      if (!timer.current) return;
      window.clearTimeout(timer.current);
      timer.current = 0;
      const { note: current, text: written, onSave: save } = latest.current;
      save({ ...current, note: written }, options);
    };
    const leave = () => flush({ keepalive: true });
    window.addEventListener("pagehide", leave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pagehide", leave);
      flush();
    };
  }, []);

  return (
    <NoteEditor
      ref={field}
      value={text}
      maxLength={MAX_LENGTH}
      onChange={(value) => {
        setText(value);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          timer.current = 0;
          onSave({ ...latest.current.note, note: value });
        }, SAVE_DELAY_MS);
      }}
      colors={{
        options: colorOptions(t),
        value: note.color,
        onChange: (color) => color && onSave({ ...note, note: text, color }),
      }}
      labels={{
        note: t("notes.write"),
        placeholder: t("notes.placeholder"),
        color: t("notes.color"),
        remove: t("notes.remove"),
        done: t("notes.done"),
      }}
      onRemove={() => {
        window.clearTimeout(timer.current);
        timer.current = 0;
        onRemove();
      }}
      onDone={onDone}
    />
  );
}
