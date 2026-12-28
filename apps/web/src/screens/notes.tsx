import type { Annotation } from "@app/api-contract";
import { Button, ChipGroup, ColorDots, EmptyState, SelectField } from "@app/ui";
import { Download, MessageSquareText } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { chapterName } from "../connectors/library.ts";
import { colorOptions, filterNotes, type NoteFilter, noteKinds } from "../connectors/notes.ts";
import { download, notesToJson, notesToMarkdown } from "../connectors/notes-export.ts";
import { useNotes } from "../reading/use-notes.ts";
import { ActivityFrame } from "./activity-frame.tsx";
import { NoteList, useNoteRemoval } from "./note-list.tsx";
import styles from "./notes.module.css";
import { Problem, problemCode } from "./problem.tsx";

const EVERY_WORK = "all";

/** Everything marked in every work. */
export function NotesScreen() {
  const { t } = useTranslation();
  return (
    <ActivityFrame tab="notes">
      <NoteBrowser
        order="recent"
        header={(notes, actions) =>
          notes.length > 0 && (
            <div className={styles.head}>
              <p>
                {t("notes.summary", {
                  notes: t("notes.count", { count: notes.length }),
                  works: t("notes.works", { count: new Set(notes.map(({ workId }) => workId)).size }),
                })}
              </p>
              <div className={styles.actions}>{actions}</div>
            </div>
          )
        }
      />
    </ActivityFrame>
  );
}

/** Notes with their filters. With a work, only its own and in the order they are read. */
export function NoteBrowser({
  workId,
  order,
  header,
}: {
  workId?: string;
  order: NoteFilter["order"];
  header?: (notes: Annotation[], actions: ReactNode) => ReactNode;
}) {
  const { t } = useTranslation();
  const store = useNotes();
  const { onRemove, toast } = useNoteRemoval(store);
  const [editing, setEditing] = useState<string | null>(null);
  const [filter, setFilter] = useState<NoteFilter>({ kind: "all", color: null, workId: null, order });
  const change = (next: Partial<NoteFilter>) => setFilter((before) => ({ ...before, ...next }));
  const all = useMemo(
    () => filterNotes(store.list, { kind: "all", color: null, workId: workId ?? null, order: "reading" }),
    [store.list, workId],
  );
  const shown = useMemo(() => filterNotes(all, filter), [all, filter]);
  const works = useMemo(() => [...new Map(all.map((note) => [note.workId, note.workTitle]))], [all]);

  if (store.error && !store.isLoaded)
    return <Problem code={problemCode(store.error)} onRetry={() => void store.refetch()} />;
  if (!store.isLoaded) return null;

  const source = (note: Annotation) => {
    const chapter = workId
      ? chapterName({ number: note.chapterNumber, title: note.chapterTitle }, t)
      : t("work.chapterShort", { number: note.chapterNumber }).toLocaleLowerCase();
    return workId ? chapter : t("notes.source", { work: note.workTitle, chapter });
  };
  // What is on screen is what is exported, always in the order of the text.
  const exported = filterNotes(all, { ...filter, order: "reading" });
  const actions = exported.length > 0 && (
    <>
      <Button
        onClick={() => download(`${t("notes.fileName")}.md`, "text/markdown", notesToMarkdown(exported, t))}
      >
        <Download size="1.125rem" aria-hidden />
        {t("notes.exportMarkdown")}
      </Button>
      <Button
        variant="ghost"
        onClick={() => download(`${t("notes.fileName")}.json`, "application/json", notesToJson(exported))}
      >
        {t("notes.exportJson")}
      </Button>
    </>
  );

  return (
    <>
      {header?.(all, actions)}
      {all.length === 0 ? (
        <EmptyState
          icon={<MessageSquareText size="2rem" aria-hidden />}
          title={t("notes.empty")}
          text={t("notes.emptyText")}
        />
      ) : (
        <>
          <div className={styles.filters}>
            <ChipGroup
              label={t("notes.kind")}
              options={noteKinds.map((value) => ({ value, label: t(`notes.${value}`) }))}
              value={filter.kind}
              onChange={(kind) => change({ kind })}
              hideLabel
            />
            <ColorDots
              optional
              label={t("notes.color")}
              options={colorOptions(t)}
              value={filter.color}
              onChange={(color) => change({ color })}
            />
            {!workId && (
              <div className={styles.selects}>
                {works.length > 1 && (
                  <SelectField
                    label={t("notes.work")}
                    options={[
                      { value: EVERY_WORK, label: t("notes.everyWork") },
                      ...works.map(([value, label]) => ({ value, label })),
                    ]}
                    value={filter.workId ?? EVERY_WORK}
                    onChange={(value) => change({ workId: value === EVERY_WORK ? null : value })}
                  />
                )}
                <SelectField
                  label={t("notes.order")}
                  options={(["recent", "reading"] as const).map((value) => ({
                    value,
                    label: t(`notes.${value}`),
                  }))}
                  value={filter.order}
                  onChange={(value) => change({ order: value })}
                />
              </div>
            )}
            {!header && <div className={styles.actions}>{actions}</div>}
          </div>
          {shown.length === 0 ? (
            <EmptyState
              icon={<MessageSquareText size="2rem" aria-hidden />}
              title={t("notes.noMatch")}
              text={t("notes.noMatchText")}
            />
          ) : (
            <NoteList
              notes={shown}
              store={store}
              onRemove={onRemove}
              source={source}
              editing={editing}
              onEdit={setEditing}
            />
          )}
        </>
      )}
      {toast}
    </>
  );
}
