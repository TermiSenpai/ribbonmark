import { ApiError, assetUrl, type Manuscript, stillUrl, TRASH_DAYS } from "@app/api-contract";
import { countWords, readingProfiles } from "@app/content";
import {
  detailsTitle,
  EditorDetails,
  EditorSurface,
  EditorTitle,
  EditorToolbar,
  useTarget,
  useWriting,
} from "@app/editor";
import { formatTimeAgo } from "@app/i18n";
import { ChapterView, typographyStyle } from "@app/reader";
import {
  Button,
  ChipGroup,
  cx,
  DataList,
  Dialog,
  IconButton,
  iconButtonClass,
  ListRows,
  Menu,
  type MenuItem,
  ReorderList,
  SelectField,
  SIDE_PANEL_QUERY,
  SidePanel,
  Toast,
  WritingBar,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate, useNavigate } from "@tanstack/react-router";
import {
  BookCheck,
  BookOpen,
  Ellipsis,
  Eye,
  FileWarning,
  History,
  ImageOff,
  List,
  PenLine,
  Plus,
  RotateCcw,
  Send,
  SquarePen,
  Trash2,
  Undo2,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { api, queries, queryClient, refreshCreations } from "../api.ts";
import { useColorMode } from "../color-mode.ts";
import { entryTitle, findingText, statusText, wordsText } from "../connectors/creations.ts";
import { sizeText } from "../connectors/files.ts";
import { chapterName, readingTime } from "../connectors/library.ts";
import { useMedia } from "../library/use-media.ts";
import { workLink } from "../library/work-items.tsx";
import { newId } from "../reading/notes.ts";
import { useReaderLabels } from "../reading/use-reader-labels.ts";
import { useReaderSettings } from "../reading/use-reader-settings.ts";
import { type Finding, findingsOf } from "../writing/checks.ts";
import type { Written } from "../writing/draft-keeper.ts";
import { checkSize } from "../writing/file-limits.ts";
import { useSamePlace } from "../writing/keep-place.ts";
import type { WritingSession } from "../writing/session.ts";
import { useEditorLabels } from "../writing/use-editor-labels.ts";
import { useKeyboardInset } from "../writing/use-keyboard-inset.ts";
import { forgetSession, useDraftStatus, useTitle, useWritingSession } from "../writing/use-session.ts";
import { Problem, problemCode } from "./problem.tsx";
import styles from "./write.module.css";

export type WriteView = "preview" | undefined;
type Message = { text: string; readId?: string };

/** Goes on where the work was left. */
export function KeepWriting({ workId }: { workId: string }) {
  const creations = useQuery({ ...queries.creations, staleTime: 0 });
  const manuscript = useQuery(queries.manuscript(workId));
  const error = creations.error ?? manuscript.error;
  if (error) return <Problem code={problemCode(error)} />;
  if (!creations.isFetchedAfterMount || !manuscript.data) return null;
  const { chapters } = manuscript.data;
  const last = creations.data?.find((creation) => creation.id === workId)?.lastChapterId;
  const chapterId = chapters.find(({ id }) => id === last)?.id ?? chapters[0]?.id;
  if (!chapterId) return <Problem code="notFound" />;
  return <Navigate to="/write/$workId/$chapterId" params={{ workId, chapterId }} replace />;
}

export function WriteScreen({
  workId,
  chapterId,
  view,
}: {
  workId: string;
  chapterId: string;
  view: WriteView;
}) {
  const { t, i18n } = useTranslation();
  const [message, setMessage] = useState<Message | null>(null);
  const manuscript = useQuery(queries.manuscript(workId));
  const { session, error, retry } = useWritingSession(chapterId, {
    placeholders: { empty: t("editor.empty"), line: t("editor.line") },
    onUploadError: (file, problem) => {
      const { name } = file;
      const code = problemCode(problem);
      const limit = sizeText(checkSize(file) ?? 0, i18n.language);
      setMessage({
        text:
          code === "file.tooLarge"
            ? t("write.tooLarge", { name, limit })
            : code === "file.unsupported"
              ? t("write.unsupported", { name })
              : code === "network"
                ? t("write.uploadOffline", { name })
                : t("write.uploadFailed", { name }),
      });
    },
  });
  const problem = manuscript.data ? error : manuscript.error;
  if (problem) {
    const again = () => {
      retry();
      void manuscript.refetch();
    };
    return <Problem code={problemCode(problem)} onRetry={again} />;
  }
  if (!session || !manuscript.data) return null;
  return (
    <Writing
      manuscript={manuscript.data}
      session={session}
      isOpening={session.chapterId !== chapterId}
      view={view}
      message={message}
      onMessage={setMessage}
    />
  );
}

const MESSAGE_MS = 8000;

function Writing({
  manuscript,
  session,
  isOpening,
  view,
  message,
  onMessage,
}: {
  manuscript: Manuscript;
  session: WritingSession;
  isOpening: boolean;
  view: WriteView;
  message: Message | null;
  onMessage: (message: Message | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const labels = useEditorLabels();
  const { mode } = useColorMode();
  const { id: workId, work, chapters } = manuscript;
  const { settings } = useReaderSettings({ id: workId, kind: work.kind });
  const { chapterId, editor, keeper } = session;
  const title = useTitle(session);
  const status = useDraftStatus(session);
  const isPhone = useMedia("(width < 45rem)");
  const hasSide = useMedia(SIDE_PANEL_QUERY);
  const hasColumn = useMedia("(width >= 80rem)");
  const [panel, setPanel] = useState<"chapters" | "details" | "history" | null>(null);
  const [version, setVersion] = useState<string | null>(null);
  const [asking, setAsking] = useState<"discard" | "remove" | Finding[] | null>(null);
  const [isPutOff, setPutOff] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const writing = useWriting({ editor, labels, createId: newId, uiLanguage: i18n.language });
  useKeyboardInset();
  const root = useRef<HTMLDivElement>(null);
  const titleField = useRef<HTMLTextAreaElement>(null);

  const chapter = chapters.find(({ id }) => id === chapterId);
  const named = { number: chapter?.number ?? "", title: title.trim() || null };
  const name = chapterName(named, t);
  const isPreview = view === "preview";
  const others = chapters.filter((item) => item.pending && item.id !== chapterId).length;
  const hasChanges = !session.isPublished || status.state !== "saved" || status.savedAt !== null;
  const pendingCount = others + (hasChanges ? 1 : 0);

  useLayoutEffect(() => {
    document.documentElement.dataset.readerTheme = mode === "dark" ? "night" : "paper";
    return () => {
      delete document.documentElement.dataset.readerTheme;
    };
  }, [mode]);
  useEffect(() => {
    const before = document.title;
    document.title = `${name} | ${work.title}`;
    return () => {
      document.title = before;
    };
  }, [name, work.title]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another chapter has been opened.
  useEffect(() => {
    setPanel(null);
    setVersion(null);
    setPutOff(false);
    onMessage(null);
    window.scrollTo(0, 0);
    // A new chapter begins by its title.
    const isNew = !title && findingsOf(editor.document(), 0).some(({ kind }) => kind === "empty");
    if (isNew) titleField.current?.focus();
  }, [chapterId]);
  useSamePlace(root, version !== null ? null : isPreview ? "preview" : "text");
  useEffect(() => {
    if (status.state !== "conflict") setPutOff(false);
  }, [status.state]);
  useEffect(() => {
    if (!message?.readId) return;
    const timer = window.setTimeout(() => onMessage(null), MESSAGE_MS);
    return () => window.clearTimeout(timer);
  }, [message, onMessage]);
  useEffect(() => {
    const save = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "s" || !(event.ctrlKey || event.metaKey) || event.altKey) return;
      event.preventDefault();
      void keeper.flush();
    };
    window.addEventListener("keydown", save);
    return () => window.removeEventListener("keydown", save);
  }, [keeper]);

  /** Does something that may fail and says so. A conflict has its own dialog. */
  const run = async (action: () => Promise<unknown>): Promise<boolean> => {
    if (isBusy) return false;
    setBusy(true);
    try {
      await action();
      return true;
    } catch (error) {
      const code = problemCode(error);
      if (code !== "draft.conflict") {
        onMessage({ text: code === "network" ? t("error.network") : t("actions.failed") });
      }
      return false;
    } finally {
      setBusy(false);
    }
  };
  const goTo = (id: string) =>
    void navigate({ to: "/write/$workId/$chapterId", params: { workId, chapterId: id } });

  const publish = async (isSure = false) => {
    if (!isSure) {
      const findings = findingsOf(editor.document(), session.uploading);
      if (findings.length > 0) return setAsking(findings);
    }
    setAsking(null);
    const isDone = await run(async () => {
      await keeper.publish();
      session.isPublished = true;
      await refreshCreations();
    });
    if (isDone) onMessage({ text: t("write.published"), readId: chapterId });
  };
  const publishAll = () =>
    run(async () => {
      await keeper.flush();
      if (hasChanges) await keeper.publish();
      session.isPublished = true;
      const { published } = await api.publishWork(workId);
      await refreshCreations();
      onMessage({ text: t("write.publishedAll", { count: published + (hasChanges ? 1 : 0) }) });
    });
  const addChapter = () =>
    run(async () => {
      const { id } = await api.addChapter(workId);
      await queryClient.invalidateQueries({ queryKey: queries.manuscript(workId).queryKey });
      setPanel(null);
      goTo(id);
    });
  const removeChapter = async () => {
    setAsking(null);
    const index = chapters.findIndex(({ id }) => id === chapterId);
    const next = chapters[index + 1] ?? chapters[index - 1];
    await run(async () => {
      await keeper.flush();
      await api.removeChapter(chapterId);
      forgetSession(session);
      if (next) goTo(next.id);
      await refreshCreations();
    });
  };
  const move = (id: string, to: number) => {
    const { queryKey } = queries.manuscript(workId);
    const from = chapters.findIndex((item) => item.id === id);
    const next = chapters.toSpliced(from, 1).toSpliced(to, 0, chapters[from]!);
    queryClient.setQueryData(queryKey, { ...manuscript, chapters: next });
    void run(async () => {
      try {
        await api.orderChapters(
          workId,
          next.map((item) => item.id),
        );
      } finally {
        await refreshCreations();
      }
    });
  };
  const restore = (written: Written) =>
    run(async () => {
      await keeper.keepPrevious();
      session.restore(written);
      setVersion(null);
      setPanel(null);
    });

  const timeAgo = (date: string) => formatTimeAgo(new Date(date), i18n.language, t, new Date());
  useMinutes(status.state === "saved" && status.savedAt !== null);
  const saved = statusText(status, timeAgo, t) || (session.isPublished ? t("write.allPublished") : "");
  const isWrong = ["offline", "failed", "conflict"].includes(status.state);

  const menu: MenuItem[] = [
    ...(isPhone || !hasColumn
      ? [
          {
            id: "chapters",
            label: t("write.chapters"),
            icon: <List size="1.125rem" aria-hidden />,
            onSelect: () => setPanel("chapters"),
          },
        ]
      : []),
    ...(isPhone
      ? [
          {
            id: "history",
            label: t("write.history"),
            icon: <History size="1.125rem" aria-hidden />,
            onSelect: () => setPanel("history"),
          },
        ]
      : []),
    {
      id: "data",
      label: t("write.workData"),
      icon: <SquarePen size="1.125rem" aria-hidden />,
      link: <Link to="/create/$workId" params={{ workId }} />,
    },
    ...(chapters.some((item) => item.published)
      ? [
          {
            id: "see",
            label: t("write.seeWork"),
            icon: <BookOpen size="1.125rem" aria-hidden />,
            link: workLink(manuscript),
          },
        ]
      : []),
    ...(others > 0
      ? [
          {
            id: "all",
            label: t("write.publishAll", { count: pendingCount }),
            icon: <Send size="1.125rem" aria-hidden />,
            onSelect: () => void publishAll(),
          },
        ]
      : []),
    ...(session.isPublished && hasChanges
      ? [
          "separator" as const,
          {
            id: "discard",
            label: t("write.discard"),
            icon: <Undo2 size="1.125rem" aria-hidden />,
            onSelect: () => setAsking("discard"),
          },
        ]
      : []),
    ...(chapters.length > 1
      ? [
          "separator" as const,
          {
            id: "remove",
            label: t("write.remove"),
            icon: <Trash2 size="1.125rem" aria-hidden />,
            danger: true,
            onSelect: () => setAsking("remove"),
          },
        ]
      : []),
  ];

  const list = (
    <Chapters
      manuscript={manuscript}
      currentId={chapterId}
      currentTitle={title}
      currentState={hasChanges ? (session.isPublished ? "pending" : "draft") : "published"}
      onMove={move}
    />
  );
  const addButton = (
    <IconButton label={t("write.addChapter")} disabled={isBusy} onClick={() => void addChapter()}>
      <Plus size="1.25rem" aria-hidden />
    </IconButton>
  );
  const historyList = (
    <Versions
      session={session}
      value={version}
      onChange={(id) => {
        setVersion(id);
        if (!hasSide) setPanel(null);
      }}
    />
  );
  const isInHistory = panel === "history" || version !== null;
  const closeHistory = () => {
    setPanel(null);
    setVersion(null);
  };

  return (
    <div
      ref={root}
      className={styles.write}
      style={typographyStyle(settings)}
      data-paragraphs={settings.paragraphs}
    >
      {isPreview ? (
        <Preview session={session} manuscript={manuscript} number={named.number} />
      ) : (
        <WritingBar
          backLink={<Link to="/create" />}
          backLabel={t("write.backToCreate")}
          work={work.title}
          chapter={name}
          status={
            <span className={cx(isWrong && styles.wrong)} role={isWrong ? "status" : undefined}>
              {status.state === "conflict" ? (
                <button type="button" onClick={() => setPutOff(false)}>
                  {saved}
                </button>
              ) : (
                saved
              )}
            </span>
          }
          tools={
            <>
              {!isPhone && (
                <IconButton
                  label={t("write.history")}
                  aria-expanded={isInHistory}
                  onClick={() => (isInHistory ? closeHistory() : setPanel("history"))}
                >
                  <History size="1.25rem" aria-hidden />
                </IconButton>
              )}
              <Menu label={t("write.options")} className={iconButtonClass()} items={menu}>
                <Ellipsis size="1.25rem" aria-hidden />
              </Menu>
              {isPhone ? (
                <IconButton
                  label={t("write.preview")}
                  onClick={() => void navigate({ to: ".", search: { view: "preview" } })}
                >
                  <Eye size="1.25rem" aria-hidden />
                </IconButton>
              ) : (
                <Button onClick={() => void navigate({ to: ".", search: { view: "preview" } })}>
                  <Eye size="1.125rem" aria-hidden />
                  {t("write.preview")}
                </Button>
              )}
              <Button variant="primary" disabled={isBusy || !hasChanges} onClick={() => void publish()}>
                {t("write.publish")}
              </Button>
            </>
          }
        />
      )}
      {/* It stays while something else is looked at, so everything can still be undone. */}
      <div className={styles.columns} hidden={isPreview} inert={isOpening}>
        {hasColumn && (
          <nav className={styles.chapters} aria-labelledby="write-chapters">
            <header>
              <h2 id="write-chapters">{t("write.chapters")}</h2>
              {addButton}
            </header>
            {list}
          </nav>
        )}
        <div className={styles.center}>
          {version !== null && (
            <Version
              session={session}
              manuscript={manuscript}
              entryId={version}
              isBusy={isBusy}
              onClose={closeHistory}
              onRestore={restore}
            />
          )}
          <div className={styles.editing} hidden={version !== null}>
            <div className={isPhone ? styles.bottomTools : styles.tools}>
              <EditorToolbar
                editor={editor}
                labels={labels}
                compact={isPhone}
                onInsert={writing.insert}
                onLink={writing.openLink}
                onLanguage={writing.openLanguage}
              />
            </div>
            <main className={styles.page}>
              <EditorSurface
                key={chapterId}
                editor={editor}
                labels={labels}
                language={work.language}
                assetUrl={assetUrl}
                stillUrl={stillUrl}
                onInsert={writing.insert}
                onDetails={() => setPanel("details")}
              >
                <EditorTitle
                  ref={titleField}
                  label={t("write.chapterTitle")}
                  placeholder={t("work.chapter", { number: named.number })}
                  language={work.language}
                  value={title}
                  onChange={(value) => session.setTitle(value)}
                  onEnter={() => editor.focusStart()}
                />
              </EditorSurface>
            </main>
          </div>
        </div>
        {hasSide && (
          <aside className={styles.side}>
            {isInHistory ? (
              <>
                <h2>{t("write.history")}</h2>
                {historyList}
              </>
            ) : (
              <Details session={session} onUploadError={(text) => onMessage({ text })} />
            )}
          </aside>
        )}
      </div>
      {writing.dialogs}
      {panel === "chapters" && !hasColumn && (
        <SidePanel
          inPage
          title={t("write.chapters")}
          closeLabel={t("reader.close")}
          onClose={() => setPanel(null)}
        >
          {list}
          <Button disabled={isBusy} onClick={() => void addChapter()}>
            <Plus size="1.125rem" aria-hidden />
            {t("write.addChapter")}
          </Button>
        </SidePanel>
      )}
      {panel === "history" && !hasSide && (
        <SidePanel title={t("write.history")} closeLabel={t("reader.close")} onClose={() => setPanel(null)}>
          {historyList}
        </SidePanel>
      )}
      {panel === "details" && !hasSide && (
        <DetailsPanel
          session={session}
          onClose={() => setPanel(null)}
          onUploadError={(text) => onMessage({ text })}
        />
      )}
      {Array.isArray(asking) && (
        <Checks
          findings={asking}
          onClose={() => setAsking(null)}
          onPublish={() => void publish(true)}
          onGo={(blockId) => {
            setAsking(null);
            requestAnimationFrame(() => {
              editor.selectBlock(blockId);
              editor.focus();
            });
          }}
        />
      )}
      {asking === "discard" && (
        <Dialog
          title={t("write.discardTitle")}
          text={t("write.discardText")}
          onClose={() => setAsking(null)}
          actions={
            <>
              <Button variant="ghost" onClick={() => setAsking(null)}>
                {t("actions.cancel")}
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setAsking(null);
                  void run(async () => {
                    session.show(await keeper.discard());
                    await refreshCreations();
                  });
                }}
              >
                {t("write.discard")}
              </Button>
            </>
          }
        />
      )}
      {asking === "remove" && (
        <Dialog
          title={t("write.removeTitle", { title: name })}
          text={t("write.removeText", { days: TRASH_DAYS })}
          onClose={() => setAsking(null)}
          actions={
            <>
              <Button variant="ghost" onClick={() => setAsking(null)}>
                {t("actions.cancel")}
              </Button>
              <Button variant="danger" onClick={() => void removeChapter()}>
                {t("actions.trash")}
              </Button>
            </>
          }
        />
      )}
      {status.state === "conflict" && !isPutOff && (
        <Dialog
          title={t("write.conflictTitle")}
          text={
            status.theirs.savedAt
              ? t("write.conflictText", {
                  time: timeAgo(status.theirs.savedAt),
                  words: wordsText(countWords(status.theirs.document), i18n.language, t),
                })
              : t("write.conflictPublished", {
                  words: wordsText(countWords(status.theirs.document), i18n.language, t),
                })
          }
          onClose={() => setPutOff(true)}
          actions={
            <>
              <Button
                variant="ghost"
                disabled={isBusy}
                onClick={() => void run(async () => session.show(await keeper.takeTheirs()))}
              >
                {t("write.takeTheirs")}
              </Button>
              <Button variant="primary" disabled={isBusy} onClick={() => void run(() => keeper.keepMine())}>
                {t("write.keepMine")}
              </Button>
            </>
          }
        />
      )}
      {message ? (
        <Toast
          action={
            <>
              {message.readId && (
                <Link
                  className={styles.toastLink}
                  to="/read/$chapterId"
                  params={{ chapterId: message.readId }}
                >
                  {t("write.read")}
                </Link>
              )}
              <Button variant="ghost" onClick={() => onMessage(null)}>
                {t("write.dismiss")}
              </Button>
            </>
          }
        >
          {message.text}
        </Toast>
      ) : (
        status.state === "failed" && (
          <Toast
            action={
              <Button variant="ghost" onClick={() => void keeper.flush()}>
                {t("error.retry")}
              </Button>
            }
          >
            {t(status.code === "notFound" ? "write.gone" : "write.failedText")}
          </Toast>
        )
      )}
    </div>
  );
}

/** Draws again every half minute, for what says how long ago something was. */
function useMinutes(isOn: boolean) {
  const [, setTurn] = useState(0);
  useEffect(() => {
    if (!isOn) return;
    const timer = window.setInterval(() => setTurn((turn) => turn + 1), 30_000);
    return () => window.clearInterval(timer);
  }, [isOn]);
}

type ChapterState = "published" | "pending" | "draft";

function Chapters({
  manuscript,
  currentId,
  currentTitle,
  currentState,
  onMove,
}: {
  manuscript: Manuscript;
  currentId: string;
  currentTitle: string;
  currentState: ChapterState;
  onMove: (id: string, to: number) => void;
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (currentId) box.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
  }, [currentId]);
  const texts = {
    published: null,
    pending: t("write.statePending"),
    draft: t("write.stateDraft"),
  };
  return (
    <div ref={box}>
      <ReorderList
        handles="start"
        labels={{
          handle: (name) => t("write.handle", { name }),
          moved: (name, place, total) => t("write.moved", { name, place, total }),
        }}
        items={manuscript.chapters.map(({ id, number, title, published, pending }) => {
          const isCurrent = id === currentId;
          const state = isCurrent ? currentState : !published ? "draft" : pending ? "pending" : "published";
          const name = chapterName({ number, title: isCurrent ? currentTitle.trim() || null : title }, t);
          return {
            id,
            name,
            current: isCurrent,
            content: (
              <Link
                className={styles.chapter}
                to="/write/$workId/$chapterId"
                params={{ workId: manuscript.id, chapterId: id }}
              >
                <span>{name}</span>
                {texts[state] && (
                  <span className={styles.dot} data-state={state} title={texts[state]}>
                    <span className={styles.hidden}>{texts[state]}</span>
                  </span>
                )}
              </Link>
            ),
          };
        })}
        onMove={onMove}
      />
    </div>
  );
}

/** Words of the text, a moment after it stops changing. */
function useWords({ editor }: WritingSession): number {
  const [words, setWords] = useState(() => countWords(editor.document()));
  useEffect(() => {
    let timer = 0;
    let counted = editor.state.doc;
    setWords(countWords(editor.document()));
    const stop = editor.subscribe(() => {
      if (editor.state.doc === counted) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        counted = editor.state.doc;
        setWords(countWords(editor.document()));
      }, 500);
    });
    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, [editor]);
  return words;
}

function useUploadErrors(onUploadError: (text: string) => void) {
  const { t } = useTranslation();
  return useCallback(
    (file: File, error: unknown) =>
      onUploadError(
        t(
          error instanceof ApiError && error.code === "file.unsupported"
            ? "write.unsupported"
            : "write.uploadFailed",
          {
            name: file.name,
          },
        ),
      ),
    [onUploadError, t],
  );
}

/** What is chosen in the text or, with nothing chosen, the chapter itself. */
function Details({
  session,
  onUploadError,
}: {
  session: WritingSession;
  onUploadError: (text: string) => void;
}) {
  const labels = useEditorLabels();
  const target = useTarget(session.editor);
  const report = useUploadErrors(onUploadError);
  if (!target) return <ChapterFacts session={session} />;
  return (
    <>
      <h2>{detailsTitle(target, labels)}</h2>
      <EditorDetails
        editor={session.editor}
        labels={labels}
        assetUrl={assetUrl}
        stillUrl={stillUrl}
        target={target}
        onUploadError={report}
      />
    </>
  );
}

function ChapterFacts({ session }: { session: WritingSession }) {
  const { t, i18n } = useTranslation();
  const profile = useSyncExternalStore(session.editor.subscribe, session.editor.readingProfile);
  const words = useWords(session);
  const status = useDraftStatus(session);
  const hasChanges = status.state !== "saved" || status.savedAt !== null;
  return (
    <>
      <h2>{t("write.thisChapter")}</h2>
      <DataList
        items={[
          { label: t("write.words"), value: new Intl.NumberFormat(i18n.language).format(words) },
          ...(words > 0 ? [{ label: t("write.reading"), value: readingTime({ words, pages: 0 }, t) }] : []),
          {
            label: t("write.state"),
            value: t(
              !session.isPublished
                ? "write.stateDraft"
                : hasChanges
                  ? "write.statePending"
                  : "write.statePublished",
            ),
          },
        ]}
      />
      <SelectField
        label={t("write.profile")}
        value={profile ?? "work"}
        options={[
          { value: "work", label: t("write.profileOfWork") },
          ...readingProfiles.map((value) => ({ value, label: t(`profile.${value}`) })),
        ]}
        onChange={(value) => session.editor.setReadingProfile(value === "work" ? null : value)}
      />
      <p className={styles.hint}>{t("write.hint")}</p>
      <p className={styles.hint}>{t("write.hintDrop")}</p>
    </>
  );
}

function DetailsPanel({
  session,
  onClose,
  onUploadError,
}: {
  session: WritingSession;
  onClose: () => void;
  onUploadError: (text: string) => void;
}) {
  const { t } = useTranslation();
  const labels = useEditorLabels();
  const target = useTarget(session.editor);
  const report = useUploadErrors(onUploadError);
  const isGone = target === null;
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (isGone) close.current();
  }, [isGone]);
  if (!target) return null;
  return (
    <SidePanel title={detailsTitle(target, labels)} closeLabel={t("reader.close")} onClose={onClose}>
      <EditorDetails
        editor={session.editor}
        labels={labels}
        assetUrl={assetUrl}
        stillUrl={stillUrl}
        target={target}
        onUploadError={report}
      />
    </SidePanel>
  );
}

function Versions({
  session,
  value,
  onChange,
}: {
  session: WritingSession;
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const words = useWords(session);
  const { data: entries } = useQuery(queries.history(session.chapterId));
  if (!entries) return null;
  return (
    <>
      <ListRows
        rows={[
          {
            id: "now",
            icon: <PenLine size="1.25rem" aria-hidden />,
            title: t("write.now"),
            detail: wordsText(words, i18n.language, t),
            current: value === null,
            onSelect: () => onChange(null),
          },
          ...entries.map((entry) => ({
            id: entry.id,
            icon:
              entry.kind === "published" ? (
                <BookCheck size="1.25rem" aria-hidden />
              ) : (
                <History size="1.25rem" aria-hidden />
              ),
            title: entryTitle(entry, i18n.language, t),
            detail: wordsText(entry.words, i18n.language, t),
            current: value === entry.id,
            onSelect: () => onChange(entry.id),
          })),
        ]}
      />
      {entries.length === 0 && <p className={styles.hint}>{t("write.noHistory")}</p>}
    </>
  );
}

function Version({
  session,
  manuscript,
  entryId,
  isBusy,
  onClose,
  onRestore,
}: {
  session: WritingSession;
  manuscript: Manuscript;
  entryId: string;
  isBusy: boolean;
  onClose: () => void;
  onRestore: (written: Written) => void;
}) {
  const { t, i18n } = useTranslation();
  const labels = useReaderLabels();
  const { data: entries } = useQuery(queries.history(session.chapterId));
  const { data: written, error } = useQuery(queries.historyText(session.chapterId, entryId));
  const entry = entries?.find(({ id }) => id === entryId);
  const number = manuscript.chapters.find(({ id }) => id === session.chapterId)?.number ?? "";
  return (
    <>
      <header className={styles.versionBar}>
        <strong>
          {entry &&
            t("write.entry", {
              date: entryTitle(entry, i18n.language, t),
              words: wordsText(entry.words, i18n.language, t),
            })}
        </strong>
        <Button variant="ghost" onClick={onClose}>
          {t("write.close")}
        </Button>
        <Button iconOnPhone disabled={!written || isBusy} onClick={() => written && onRestore(written)}>
          <RotateCcw size="1.125rem" aria-hidden />
          <span>{t("write.restore")}</span>
        </Button>
      </header>
      {error && <Problem code={problemCode(error)} />}
      {written && (
        <div className={styles.page}>
          <ChapterView
            document={written.document}
            title={written.title ?? t("work.chapter", { number })}
            language={manuscript.work.language}
            labels={labels}
            assetUrl={assetUrl}
            stillUrl={stillUrl}
            viewerTitle={manuscript.work.title}
            finished
          />
        </div>
      )}
    </>
  );
}

const screens = ["phone", "tablet", "computer"] as const;

/** The chapter as it will be read, in the width of each kind of screen. */
function Preview({
  session,
  manuscript,
  number,
}: {
  session: WritingSession;
  manuscript: Manuscript;
  number: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const labels = useReaderLabels();
  const [screen, setScreen] = useState<(typeof screens)[number]>("phone");
  const isPhone = useMedia("(width < 45rem)");
  const written = useMemo(() => session.read(), [session]);
  const { work } = manuscript;
  const back = () => void navigate({ to: ".", search: {}, replace: true });
  return (
    <>
      <WritingBar
        backLink={<Link to="." search={{}} replace />}
        backLabel={t("write.keepWriting")}
        work={work.title}
        chapter={chapterName({ number, title: written.title }, t)}
        tools={
          <Button iconOnPhone onClick={back}>
            <PenLine size="1.125rem" aria-hidden />
            <span>{t("write.keepWriting")}</span>
          </Button>
        }
      >
        {!isPhone && (
          <ChipGroup
            hideLabel
            label={t("write.screens")}
            options={screens.map((value) => ({ value, label: t(`write.${value}`) }))}
            value={screen}
            onChange={setScreen}
          />
        )}
      </WritingBar>
      <main className={styles.preview} data-screen={isPhone ? undefined : screen}>
        <ChapterView
          document={written.document}
          title={written.title ?? t("work.chapter", { number })}
          eyebrow={written.title ? t("work.chapter", { number }) : undefined}
          language={work.language}
          labels={labels}
          assetUrl={assetUrl}
          stillUrl={stillUrl}
          viewerTitle={work.title}
        />
      </main>
    </>
  );
}

function Checks({
  findings,
  onClose,
  onPublish,
  onGo,
}: {
  findings: Finding[];
  onClose: () => void;
  onPublish: () => void;
  onGo: (blockId: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      title={t("write.checkTitle")}
      text={t("write.checkText")}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("write.keepWriting")}
          </Button>
          <Button variant="primary" onClick={onPublish}>
            {t("write.publish")}
          </Button>
        </>
      }
    >
      <ListRows
        rows={findings.map((finding) => {
          const { kind, blockId } = finding;
          return {
            id: kind,
            icon:
              kind === "alt" ? (
                <ImageOff size="1.25rem" aria-hidden />
              ) : (
                <FileWarning size="1.25rem" aria-hidden />
              ),
            title: findingText(finding, t),
            ...(blockId ? { detail: t("write.go"), onSelect: () => onGo(blockId) } : {}),
          };
        })}
      />
    </Dialog>
  );
}
