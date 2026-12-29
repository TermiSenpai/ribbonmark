import {
  type ExportFormat,
  exportFormats,
  exportUrl,
  type List,
  TRASH_DAYS,
  type WorkSummary,
} from "@app/api-contract";
import {
  Button,
  ButtonLink,
  Checkbox,
  Dialog,
  ListRows,
  Menu,
  type MenuItem,
  TextField,
  Toast,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowDownToLine,
  BookmarkPlus,
  BookOpen,
  CheckCheck,
  CirclePlay,
  CircleX,
  Copy,
  Download,
  Ellipsis,
  FolderDown,
  Images,
  LibraryBig,
  LibrarySquare,
  Package,
  Pause,
  PenLine,
  RotateCcw,
  SquarePen,
  Trash2,
} from "lucide-react";
import { createContext, type FormEvent, type ReactNode, use, useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../account/form-dialog.tsx";
import { useAccount } from "../account/session.ts";
import { api, changes, queries, queryClient, refreshCreations, refreshLists, refreshWorks } from "../api.ts";
import { type ReadAction, readAction } from "../connectors/library.ts";
import { newId } from "../reading/notes.ts";
import { DownloadDialog } from "./download-dialog.tsx";
import { LibraryField } from "./library-field.tsx";
import { readAgain } from "./read-again.ts";
import styles from "./work-actions.module.css";
import { chapterLink } from "./work-items.tsx";

type Actions = {
  /** Tries a change and brings what it changed. If it fails, it says so. */
  run: (change: () => Promise<unknown>, refresh?: () => Promise<unknown>) => Promise<boolean>;
  save: (works: readonly WorkSummary[]) => void;
  itemsFor: (work: WorkSummary) => MenuItem[];
  setState: (works: readonly WorkSummary[], state: "paused" | "dropped" | null) => Promise<boolean>;
  markRead: (works: readonly WorkSummary[]) => Promise<boolean>;
  /** Opens its first chapter with nothing read. Its page can bring back what was. */
  startAgain: (work: WorkSummary) => Promise<boolean>;
  /** Keeps it on this device, after asking what is wanted. */
  download: (work: Pick<WorkSummary, "id" | "title">) => void;
  /** Sends it to the trash, after asking. */
  remove: (work: Removable) => void;
};
type Removable = Pick<WorkSummary, "id" | "title" | "written">;

const ActionsContext = createContext<Actions | null>(null);

export function useWorkActions(): Actions {
  const actions = use(ActionsContext);
  if (!actions) throw new Error("Works are drawn inside WorkActions");
  return actions;
}

const chaptersOf = async (work: WorkSummary) =>
  (await queryClient.fetchQuery(queries.work(work.id))).chapters;

/** What can be done with a work from anywhere it is shown. Its dialogs live here, once. */
export function WorkActions({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState<readonly WorkSummary[] | null>(null);
  const [forgetting, setForgetting] = useState<WorkSummary | null>(null);
  const [removing, setRemoving] = useState<Removable | null>(null);
  const [copying, setCopying] = useState<WorkSummary | null>(null);
  const [exporting, setExporting] = useState<WorkSummary | null>(null);
  const [downloading, setDownloading] = useState<Pick<WorkSummary, "id" | "title"> | null>(null);
  const [moving, setMoving] = useState<WorkSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const navigate = useNavigate();
  const { canEdit } = useAccount();
  const { data: libraries } = useQuery(queries.libraries);
  const canMove = canEdit && libraries !== undefined && libraries.length > 1;

  const actions = useMemo((): Actions => {
    const run: Actions["run"] = async (change, refresh = refreshWorks) => {
      try {
        await change();
        setFailed(false);
        await refresh();
        return true;
      } catch {
        setFailed(true);
        return false;
      }
    };
    const setState: Actions["setState"] = (works, state) =>
      run(() => Promise.all(works.map((work) => changes.setState(work.id, state))));
    const markRead: Actions["markRead"] = (works) =>
      run(async () => {
        for (const work of works) {
          const unread = (await chaptersOf(work)).filter(({ finished }) => !finished).map(({ id }) => id);
          if (unread.length > 0) await changes.markChapters(work.id, unread, true);
        }
      });
    const startAgain: Actions["startAgain"] = (work) =>
      run(async () => {
        const chapterId = await readAgain(work.id);
        if (chapterId) await navigate({ to: "/read/$chapterId", params: { chapterId } });
      });
    const itemsFor = (work: WorkSummary): MenuItem[] => {
      const isChosen = work.state === "paused" || work.state === "dropped";
      return [
        {
          id: "save",
          label: t("actions.save"),
          icon: <BookmarkPlus size="1.125rem" aria-hidden />,
          onSelect: () => setSaving([work]),
        },
        "separator",
        ...(isChosen
          ? [
              {
                id: "resume",
                label: t("actions.resume"),
                icon: <CirclePlay size="1.125rem" aria-hidden />,
                onSelect: () => void setState([work], null),
              },
            ]
          : []),
        ...(work.state !== "paused" && work.state !== "finished"
          ? [
              {
                id: "pause",
                label: t("actions.pause"),
                icon: <Pause size="1.125rem" aria-hidden />,
                onSelect: () => void setState([work], "paused"),
              },
            ]
          : []),
        ...(work.state !== "dropped" && work.state !== "finished"
          ? [
              {
                id: "drop",
                label: t("actions.drop"),
                icon: <CircleX size="1.125rem" aria-hidden />,
                onSelect: () => void setState([work], "dropped"),
              },
            ]
          : []),
        ...(work.state === "finished" ? [] : ["separator" as const]),
        ...(readAction(work, t)?.startsAgain
          ? [
              {
                id: "again",
                label: t("work.readAgain"),
                icon: <BookOpen size="1.125rem" aria-hidden />,
                onSelect: () => void startAgain(work),
              },
            ]
          : []),
        ...(work.next
          ? [
              {
                id: "read",
                label: t("actions.markRead"),
                icon: <CheckCheck size="1.125rem" aria-hidden />,
                onSelect: () => void markRead([work]),
              },
            ]
          : []),
        ...(work.reading
          ? [
              {
                id: "unread",
                label: t("actions.markUnread"),
                icon: <RotateCcw size="1.125rem" aria-hidden />,
                onSelect: () => setForgetting(work),
              },
            ]
          : []),
        ...(work.series
          ? [
              "separator" as const,
              {
                id: "series",
                label: t("actions.series"),
                icon: <LibraryBig size="1.125rem" aria-hidden />,
                link: <Link to="/series/$name" params={{ name: work.series }} />,
              },
            ]
          : []),
        "separator",
        ...(!canEdit
          ? []
          : work.written
            ? [
                {
                  id: "write",
                  label: t("actions.write"),
                  icon: <PenLine size="1.125rem" aria-hidden />,
                  link: <Link to="/write/$workId" params={{ workId: work.id }} />,
                },
                {
                  id: "data",
                  label: t("actions.editData"),
                  icon: <SquarePen size="1.125rem" aria-hidden />,
                  link: <Link to="/create/$workId" params={{ workId: work.id }} />,
                },
              ]
            : [
                {
                  id: "copy",
                  label: t("actions.copy"),
                  icon: <Copy size="1.125rem" aria-hidden />,
                  onSelect: () => setCopying(work),
                },
              ]),
        {
          id: "download",
          label: t("downloads.forOffline"),
          icon: <ArrowDownToLine size="1.125rem" aria-hidden />,
          onSelect: () => setDownloading(work),
        },
        {
          id: "export",
          label: t("export.action"),
          icon: <Download size="1.125rem" aria-hidden />,
          onSelect: () => setExporting(work),
        },
        ...(canMove
          ? [
              {
                id: "move",
                label: t("libraries.move"),
                icon: <LibrarySquare size="1.125rem" aria-hidden />,
                onSelect: () => setMoving(work),
              },
            ]
          : []),
        ...(canEdit
          ? [
              {
                id: "trash",
                label: t("actions.trash"),
                icon: <Trash2 size="1.125rem" aria-hidden />,
                danger: true,
                onSelect: () => setRemoving(work),
              },
            ]
          : []),
      ];
    };
    return {
      run,
      save: setSaving,
      itemsFor,
      setState,
      markRead,
      startAgain,
      download: setDownloading,
      remove: setRemoving,
    };
  }, [t, navigate, canEdit, canMove]);

  return (
    <ActionsContext value={actions}>
      {children}
      {saving && <SaveDialog works={saving} run={actions.run} onClose={() => setSaving(null)} />}
      {forgetting && (
        <Dialog
          title={t("actions.unreadTitle", { title: forgetting.title })}
          text={t("actions.unreadText")}
          onClose={() => setForgetting(null)}
          actions={
            <>
              <Button variant="ghost" onClick={() => setForgetting(null)}>
                {t("actions.cancel")}
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setForgetting(null);
                  void actions.run(async () => {
                    const ids = (await chaptersOf(forgetting)).map(({ id }) => id);
                    await changes.markChapters(forgetting.id, ids, false);
                  });
                }}
              >
                {t("actions.markUnread")}
              </Button>
            </>
          }
        />
      )}
      {removing && (
        <Dialog
          title={t("actions.trashTitle", { title: removing.title })}
          text={removing.written ? t("actions.trashText", { days: TRASH_DAYS }) : t("actions.trashLinked")}
          onClose={() => setRemoving(null)}
          actions={
            <>
              <Button variant="ghost" onClick={() => setRemoving(null)}>
                {t("actions.cancel")}
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setRemoving(null);
                  void actions.run(async () => {
                    await api.removeWork(removing.id);
                    // Its own page has nothing to show any more.
                    if (window.location.pathname.startsWith(`/works/${removing.id}`)) {
                      await navigate({ to: "/library" });
                    }
                  }, refreshCreations);
                }}
              >
                {t("actions.trash")}
              </Button>
            </>
          }
        />
      )}
      {downloading && <DownloadDialog work={downloading} onClose={() => setDownloading(null)} />}
      {moving && <MoveDialog work={moving} onClose={() => setMoving(null)} />}
      {exporting && <ExportDialog work={exporting} onClose={() => setExporting(null)} />}
      {copying && <CopyDialog work={copying} run={actions.run} onClose={() => setCopying(null)} />}
      {failed && (
        <Toast
          action={
            <Button variant="ghost" onClick={() => setFailed(false)}>
              {t("reader.dismiss")}
            </Button>
          }
        >
          {t("actions.failed")}
        </Toast>
      )}
    </ActionsContext>
  );
}

/** To another library, that other people may see. */
function MoveDialog({ work, onClose }: { work: WorkSummary; onClose: () => void }) {
  const { t } = useTranslation();
  const [libraryId, setLibraryId] = useState(work.libraryId);
  return (
    <FormDialog
      title={t("libraries.moveTitle", { title: work.title })}
      text={t("libraries.moveText")}
      action={t("libraries.moveAction")}
      ready={libraryId !== work.libraryId}
      onSubmit={async () => {
        await api.moveWork(work.id, libraryId);
        await refreshCreations();
      }}
      onClose={onClose}
    >
      <LibraryField value={libraryId} onChange={setLibraryId} />
    </FormDialog>
  );
}

/** What is read from a folder is changed in a copy, because the folder is not touched. */
function CopyDialog({ work, run, onClose }: { work: WorkSummary; run: Actions["run"]; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const form = useId();
  const [title, setTitle] = useState(t("actions.copyDefault", { title: work.title }));
  const [isBusy, setBusy] = useState(false);
  const copy = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || isBusy) return;
    setBusy(true);
    let id = "";
    let first: string | undefined;
    const isDone = await run(async () => {
      id = (await api.copyWork(work.id, title.trim())).id;
      first = (await queryClient.fetchQuery(queries.manuscript(id))).chapters[0]?.id;
    }, refreshCreations);
    setBusy(false);
    if (!isDone || !first) return;
    onClose();
    void navigate({ to: "/write/$workId/$chapterId", params: { workId: id, chapterId: first } });
  };
  return (
    <Dialog
      title={t("actions.copyTitle", { title: work.title })}
      text={t("actions.copyText")}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("actions.cancel")}
          </Button>
          <Button variant="primary" type="submit" form={form} disabled={isBusy || !title.trim()}>
            {t("actions.copyCreate")}
          </Button>
        </>
      }
    >
      <form id={form} onSubmit={copy}>
        <TextField label={t("actions.copyName")} maxLength={300} value={title} onChange={setTitle} />
      </form>
    </Dialog>
  );
}

const exportIcons = { epub: BookOpen, cbz: Images, markdown: FolderDown, package: Package };

/** Each one is a file that the browser downloads. */
function ExportDialog({ work, onClose }: { work: WorkSummary; onClose: () => void }) {
  const { t } = useTranslation();
  const { title } = work;
  // The others have texts, which would stay out.
  const formats = exportFormats.filter((format) => format !== "cbz" || work.pages > 0);
  const fileOf = (format: ExportFormat) =>
    format === "epub" || format === "cbz"
      ? `${title}.${format}`
      : `${format === "package" ? t("export.packageFile", { title }) : title}.zip`;
  return (
    <Dialog
      title={t("export.title", { title: work.title })}
      text={t("export.text")}
      onClose={onClose}
      actions={
        <Button variant="ghost" onClick={onClose}>
          {t("actions.close")}
        </Button>
      }
    >
      <ListRows
        rows={formats.map((format) => {
          const Icon = exportIcons[format];
          return {
            id: format,
            icon: <Icon size="1.25rem" aria-hidden />,
            title: t(`export.${format}`),
            detail: t(`export.${format}Text`),
            // biome-ignore lint/a11y/useAnchorContent: the row puts its title inside.
            link: <a href={exportUrl(work.id, format)} download={fileOf(format)} onClick={onClose} />,
          };
        })}
      />
    </Dialog>
  );
}

/** The main button of a work. */
export function ReadButton({ work, action }: { work: WorkSummary; action: NonNullable<ReadAction> }) {
  const { startAgain } = useWorkActions();
  const [isBusy, setBusy] = useState(false);
  if (!action.startsAgain)
    return (
      <ButtonLink variant="primary" size="lg" link={chapterLink(action.chapterId)}>
        {action.label}
      </ButtonLink>
    );
  return (
    <Button
      variant="primary"
      size="lg"
      disabled={isBusy}
      onClick={async () => {
        setBusy(true);
        await startAgain(work);
        setBusy(false);
      }}
    >
      {action.label}
    </Button>
  );
}

/** The three dots of a work. */
export function WorkMenu({ work, className }: { work: WorkSummary; className: string }) {
  const { t } = useTranslation();
  const { itemsFor } = useWorkActions();
  return (
    <Menu label={t("actions.menu", { title: work.title })} className={className} items={itemsFor(work)}>
      <Ellipsis size="1.25rem" aria-hidden />
    </Menu>
  );
}

function SaveDialog({
  works,
  run,
  onClose,
}: {
  works: readonly WorkSummary[];
  run: Actions["run"];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { data } = useQuery(queries.lists);
  const [name, setName] = useState("");
  const lists = data?.filter((list) => list.rules === null);
  const ids = works.map((work) => work.id);

  const toggle = (list: List, isIn: boolean) => {
    const others = list.workIds.filter((id) => !ids.includes(id));
    // The ones that were there keep their place.
    const next = isIn ? [...list.workIds, ...ids.filter((id) => !list.workIds.includes(id))] : others;
    void run(() => api.setListWorks(list.id, next), refreshLists);
  };
  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    const id = newId();
    const isDone = await run(async () => {
      await api.saveList(id, { name, rules: null });
      await api.setListWorks(id, ids);
    }, refreshLists);
    if (isDone) setName("");
  };

  return (
    <Dialog
      title={
        works.length === 1
          ? t("actions.saveTitle", { title: works[0]!.title })
          : t("actions.saveMany", { count: works.length })
      }
      onClose={onClose}
      actions={
        <Button variant="primary" onClick={onClose}>
          {t("actions.done")}
        </Button>
      }
    >
      {lists && lists.length > 0 ? (
        <ul className={styles.lists}>
          {lists.map((list) => {
            const there = ids.filter((id) => list.workIds.includes(id)).length;
            return (
              <li key={list.id}>
                <Checkbox
                  checked={there === ids.length}
                  partial={there > 0 && there < ids.length}
                  onChange={(isIn) => toggle(list, isIn)}
                >
                  <span className={styles.name}>{list.name}</span>
                </Checkbox>
                <span className={styles.count}>{list.workIds.length}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        lists && <p className={styles.count}>{t("actions.noLists")}</p>
      )}
      <form className={styles.create} onSubmit={create}>
        <TextField
          label={t("actions.newList")}
          placeholder={t("actions.name")}
          maxLength={80}
          value={name}
          onChange={setName}
        />
        <Button type="submit" disabled={!name.trim()}>
          {t("actions.create")}
        </Button>
      </form>
    </Dialog>
  );
}
