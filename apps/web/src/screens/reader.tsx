import { assetUrl, type Chapter, markColors, stillUrl, type WorkDetail } from "@app/api-contract";
import {
  ChapterView,
  hasAnimations,
  minutesToRead,
  type ReaderLabels,
  type Sound,
  typographyStyle,
} from "@app/reader";
import {
  Button,
  ButtonLink,
  ChapterEnd,
  ChapterList,
  cx,
  IconButton,
  ReaderBar,
  ReaderFooter,
  SidePanel,
  Tabs,
  Toast,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ALargeSmall, Bookmark, List, Maximize, Minimize, Pause, Play } from "lucide-react";
import { type MouseEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { queries, queryClient } from "../api.ts";
import { useColorMode } from "../color-mode.ts";
import {
  chapterMeta,
  chapterName,
  coverOf,
  isUnread,
  readingTime,
  sectionsOf,
} from "../connectors/library.ts";
import { useAnimationsPaused } from "../reading/use-animations.ts";
import { useBars } from "../reading/use-bars.ts";
import { useChapterPosition } from "../reading/use-chapter-position.ts";
import { useReaderSettings } from "../reading/use-reader-settings.ts";
import { useFullscreen, useWakeLock } from "../reading/use-screen.ts";
import { useChapterNotes } from "./chapter-notes.tsx";
import { Problem, problemCode } from "./problem.tsx";
import styles from "./reader.module.css";
import { ReaderSettingsForm } from "./reader-settings-form.tsx";

export function ReaderScreen({ chapterId, noteId }: { chapterId: string; noteId?: string | undefined }) {
  const chapter = useQuery(queries.chapter(chapterId));
  const work = useQuery({ ...queries.work(chapter.data?.workId ?? ""), enabled: chapter.data !== undefined });
  const error = chapter.error ?? work.error;
  if (chapter.data && work.data && (chapter.isFetchedAfterMount || chapter.isError)) {
    return <OpenChapter chapter={chapter.data} work={work.data} noteId={noteId} />;
  }
  if (!error) return null;
  const retry = () => {
    void chapter.refetch();
    void work.refetch();
  };
  return <Problem code={problemCode(error)} onRetry={retry} />;
}

const RETURN_OFFER_MS = 20_000;

function OpenChapter({
  chapter,
  work,
  noteId,
}: {
  chapter: Chapter;
  work: WorkDetail;
  noteId: string | undefined;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const article = useRef<HTMLElement>(null);
  const labels = useReaderLabels();
  const { settings, change, ready } = useReaderSettings(work);
  const { mode } = useColorMode();
  const position = useChapterPosition(chapter, article);
  const bars = useBars();
  const fullscreen = useFullscreen();
  const [panel, setPanel] = useState<"contents" | "notes" | "settings" | null>(null);
  const [animationsPaused, setAnimationsPaused] = useAnimationsPaused();
  const [sound, setSound] = useState<Sound | null>(null);
  const isAnimated = useMemo(() => hasAnimations(chapter.document), [chapter.document]);
  const noteWasOpen = useRef(false);
  const theme = settings.theme === "auto" ? (mode === "dark" ? "night" : "paper") : settings.theme;
  const title = chapter.title ?? t("work.chapter", { number: chapter.number });
  const barsHidden = !bars.visible && panel === null;
  const showNotes = useCallback(() => setPanel("notes"), []);
  const notes = useChapterNotes({
    chapter,
    work,
    article,
    position,
    noteId,
    isReady: position.isReady && ready,
    onMove: bars.ignoreNextScroll,
    onWrite: showNotes,
  });
  useWakeLock();

  useLayoutEffect(() => {
    document.documentElement.dataset.readerTheme = theme;
    return () => {
      delete document.documentElement.dataset.readerTheme;
    };
  }, [theme]);

  useEffect(() => {
    const before = document.title;
    document.title = `${title} | ${work.title}`;
    return () => {
      document.title = before;
    };
  }, [title, work.title]);

  // The next chapter is ready by the time this one ends.
  const isNearEnd = position.progress > 0.7;
  useEffect(() => {
    if (isNearEnd && chapter.nextId) void queryClient.prefetchQuery(queries.chapter(chapter.nextId));
  }, [isNearEnd, chapter.nextId]);

  const { canReturn, forgetOrigin } = position;
  useEffect(() => {
    if (!canReturn) return;
    const timer = window.setTimeout(forgetOrigin, RETURN_OFFER_MS);
    return () => window.clearTimeout(timer);
  }, [canReturn, forgetOrigin]);

  const open = (id: string | null) => {
    if (!id) return;
    position.saveNow();
    void navigate({ to: "/read/$chapterId", params: { chapterId: id } });
  };
  const toggle = (name: "contents" | "notes" | "settings") =>
    setPanel((current) => (current === name ? null : name));

  const goToSection = (blockId: string) => {
    uncover();
    bars.ignoreNextScroll();
    position.goToBlock(blockId);
  };
  /** On small screens the panel covers the text it leads to. */
  const uncover = () => {
    if (document.querySelector("dialog:modal")) setPanel(null);
  };

  const keys: Record<string, () => void> = {
    t: () => toggle("contents"),
    a: () => toggle("settings"),
    p: () => isAnimated && setAnimationsPaused(!animationsPaused),
    f: () => fullscreen.supported && fullscreen.toggle(),
    "[": () => open(chapter.previousId),
    "]": () => open(chapter.nextId),
    b: notes.toggleBookmark,
    n: () => notes.write() || toggle("notes"),
    c: notes.copy,
    delete: notes.removeActive,
    ...Object.fromEntries(markColors.map((color, index) => [`${index + 1}`, () => notes.paint(color)])),
    escape: () => notes.dismiss() || (panel ? setPanel(null) : bars.toggle()),
  };
  const latestKeys = useRef(keys);
  latestKeys.current = keys;
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof Element &&
        event.target.closest("select, textarea, input:not([type=range], [type=radio])");
      // The image viewer and the sheet on phones close by themselves.
      const covered = document.querySelector("dialog:modal") !== null;
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.repeat ||
        typing ||
        covered
      )
        return;
      latestKeys.current[event.key.toLowerCase()]?.();
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);

  const handleTap = (event: MouseEvent) => {
    const onControl =
      event.target instanceof Element &&
      event.target.closest("a, button, summary, input, dialog, mark, [role=toolbar], [data-player]");
    if (onControl || noteWasOpen.current || window.getSelection()?.toString()) return;
    if (!notes.dismiss()) bars.toggle();
  };

  const percent = Math.round(position.progress * 100);
  const minutesLeft = minutesToRead(chapter.words * (1 - position.progress));

  return (
    <div
      className={cx(styles.reader, panel && styles.withPanel)}
      style={typographyStyle(settings)}
      data-paragraphs={settings.paragraphs}
    >
      <ReaderBar
        hidden={barsHidden}
        backLink={<Link to="/works/$workId" params={{ workId: work.id }} onClick={position.saveNow} />}
        backLabel={t("reader.back")}
        work={work.title}
        chapter={chapterName(chapter, t)}
        toolsLabel={t("reader.tools")}
        tools={
          <>
            {sound && (
              <IconButton
                label={t(sound.playing ? "reader.pauseSound" : "reader.playSound", { title: sound.title })}
                onClick={sound.toggle}
              >
                {sound.playing ? <Pause size={20} aria-hidden /> : <Play size={20} aria-hidden />}
              </IconButton>
            )}
            <IconButton
              label={t("reader.contents")}
              shortcut="t"
              aria-expanded={panel === "contents" || panel === "notes"}
              onClick={() => toggle("contents")}
            >
              <List size={20} aria-hidden />
            </IconButton>
            <IconButton
              label={t(notes.bookmarkInView ? "reader.removeBookmark" : "reader.bookmark")}
              shortcut="b"
              onClick={notes.toggleBookmark}
            >
              <Bookmark size={20} fill={notes.bookmarkInView ? "currentColor" : "none"} aria-hidden />
            </IconButton>
            <IconButton
              label={t("reader.settings")}
              shortcut="a"
              aria-expanded={panel === "settings"}
              onClick={() => toggle("settings")}
            >
              <ALargeSmall size={22} aria-hidden />
            </IconButton>
            {fullscreen.supported && (
              <IconButton
                className={styles.wideOnly}
                label={fullscreen.active ? t("reader.exitFullscreen") : t("reader.fullscreen")}
                shortcut="f"
                onClick={fullscreen.toggle}
              >
                {fullscreen.active ? <Minimize size={20} aria-hidden /> : <Maximize size={20} aria-hidden />}
              </IconButton>
            )}
          </>
        }
      />
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape does the same with the keyboard. */}
      <main
        className={styles.page}
        data-ready={position.isReady && ready}
        onPointerDownCapture={() => {
          // A tap that closes a footnote does nothing else.
          noteWasOpen.current = document.querySelector("[popover]:popover-open") !== null;
        }}
        onClick={handleTap}
      >
        <ChapterView
          ref={article}
          document={chapter.document}
          title={title}
          eyebrow={chapter.title ? t("work.chapter", { number: chapter.number }) : undefined}
          language={work.language}
          labels={labels}
          assetUrl={assetUrl}
          stillUrl={stillUrl}
          viewerTitle={`${work.title}, ${t("work.chapterShort", { number: chapter.number }).toLocaleLowerCase()}`}
          finished={position.finished}
          animationsPaused={animationsPaused}
          onSound={setSound}
          marks={notes.marks}
          onMark={notes.onMark}
        />
        <End chapter={chapter} work={work} finished={position.finished} onAgain={position.toStart} />
      </main>
      <ReaderFooter
        hidden={barsHidden}
        progress={position.progress}
        progressText={t("reader.percent", { percent })}
        remaining={
          minutesLeft === 0 ? t("reader.endReached") : t("reader.minutesLeft", { count: minutesLeft })
        }
        labels={{ position: t("reader.position"), previous: t("reader.previous"), next: t("reader.next") }}
        onSeek={(value) => {
          bars.ignoreNextScroll();
          position.seek(value);
        }}
        onPrevious={chapter.previousId ? () => open(chapter.previousId) : undefined}
        onNext={chapter.nextId ? () => open(chapter.nextId) : undefined}
      />
      {panel === "settings" && (
        <SidePanel title={t("reader.settings")} closeLabel={t("reader.close")} onClose={() => setPanel(null)}>
          <ReaderSettingsForm
            settings={{ ...settings, theme }}
            animations={isAnimated ? { paused: animationsPaused, onChange: setAnimationsPaused } : undefined}
            onChange={change}
          />
        </SidePanel>
      )}
      {notes.bar}
      {(panel === "contents" || panel === "notes") && (
        <SidePanel title={t("reader.thisWork")} closeLabel={t("reader.close")} onClose={() => setPanel(null)}>
          <Tabs
            label={t("reader.thisWork")}
            tabs={[
              { id: "contents", label: t("work.contents") },
              { id: "notes", label: t("reader.notes") },
            ]}
            value={panel}
            onChange={setPanel}
          >
            {panel === "notes" ? (
              notes.list(uncover)
            ) : (
              <ChapterList
                labels={{ finished: t("work.finished"), isNew: t("work.new"), progress: t("work.progress") }}
                items={work.chapters.map((item) => ({
                  id: item.id,
                  title: chapterName(item, t),
                  meta: chapterMeta(item, t),
                  progress: item.id === chapter.id ? position.progress : item.progress,
                  finished: item.id === chapter.id ? position.finished : item.finished,
                  isNew:
                    item.id !== chapter.id &&
                    isUnread(item) &&
                    work.newChapters.some(({ id }) => id === item.id),
                  current: item.id === chapter.id,
                  sections:
                    item.id === chapter.id
                      ? sectionsOf(chapter.document, position.currentBlockId, item.narrator).map(
                          (section) => ({
                            ...section,
                            onSelect: () => goToSection(section.id),
                          }),
                        )
                      : [],
                  link: (
                    <Link
                      to="/read/$chapterId"
                      params={{ chapterId: item.id }}
                      onClick={() => {
                        position.saveNow();
                        setPanel(null);
                      }}
                    />
                  ),
                }))}
              />
            )}
          </Tabs>
        </SidePanel>
      )}
      {notes.toast ??
        (position.canReturn ? (
          <Toast
            action={
              <Button
                variant="ghost"
                onClick={() => {
                  bars.ignoreNextScroll();
                  position.returnToOrigin();
                }}
              >
                {t("reader.returnBack")}
              </Button>
            }
          >
            {t("reader.percent", { percent })}
          </Toast>
        ) : (
          position.isApproximate && (
            <Toast
              action={
                <Button variant="ghost" onClick={position.dismissApproximate}>
                  {t("reader.dismiss")}
                </Button>
              }
            >
              {t("reader.approximate")}
            </Toast>
          )
        ))}
    </div>
  );
}

function End({
  chapter,
  work,
  finished,
  onAgain,
}: {
  chapter: Chapter;
  work: WorkDetail;
  finished: boolean;
  onAgain: () => void;
}) {
  const { t } = useTranslation();
  const next = work.chapters.find((item) => item.id === chapter.nextId);
  const read = work.chapters.reduce(
    (sum, item) =>
      sum + item.words * (item.finished || (item.id === chapter.id && finished) ? 1 : item.progress),
    0,
  );
  const percent = work.words === 0 ? 0 : Math.round((read / work.words) * 100);
  const last =
    work.status === "ongoing"
      ? { title: t("chapterEnd.upToDate"), text: t("chapterEnd.upToDateText") }
      : { title: t("chapterEnd.completed"), text: t("chapterEnd.halfway", { percent: 100 }) };
  const summary = next
    ? {
        title: t("chapterEnd.finished", { number: chapter.number }),
        text: t("chapterEnd.halfway", { percent }),
      }
    : last;

  return (
    <div className={styles.end}>
      <ChapterEnd
        {...summary}
        againLabel={t("chapterEnd.again")}
        onAgain={onAgain}
        next={
          next && {
            meta: t("chapterEnd.next", { time: readingTime(next.words, t) }),
            title: chapterName(next, t),
            cover: coverOf(work),
            action: (
              <ButtonLink
                variant="primary"
                size="lg"
                link={<Link to="/read/$chapterId" params={{ chapterId: next.id }} />}
              >
                {t("chapterEnd.keepReading")}
              </ButtonLink>
            ),
          }
        }
        links={
          <>
            <ButtonLink variant="ghost" link={<Link to="/works/$workId" params={{ workId: work.id }} />}>
              {t("chapterEnd.backToWork")}
            </ButtonLink>
            <ButtonLink variant="ghost" link={<Link to="/" />}>
              {t("chapterEnd.backToHome")}
            </ButtonLink>
          </>
        }
      />
    </div>
  );
}

function useReaderLabels(): ReaderLabels {
  const { t } = useTranslation();
  return useMemo(
    () => ({
      unsupported: t("content.unsupported"),
      mediaFailed: t("content.mediaFailed"),
      retry: t("content.retry"),
      download: t("content.download"),
      openImage: t("content.openImage"),
      moreImages: (count) => t("content.moreImages", { count }),
      playAnimation: t("content.playAnimation"),
      pauseAnimation: t("content.pauseAnimation"),
      close: t("reader.close"),
      footnotes: t("content.footnotes"),
      backToText: t("content.backToText"),
      footnote: (number) => t("content.footnote", { number }),
      seeNote: t("notes.see"),
      bookmark: t("notes.bookmark"),
      callout: {
        letter: t("content.letter"),
        chat: t("content.chat"),
        system: t("content.system"),
        "author-note": t("content.author-note"),
        spoiler: t("content.showSpoiler"),
        details: t("content.details"),
      },
      player: {
        play: t("player.play"),
        pause: t("player.pause"),
        mute: t("player.mute"),
        unmute: t("player.unmute"),
        position: t("player.position"),
        speed: (rate) => t("player.speed", { rate }),
        captions: t("player.captions"),
        pictureInPicture: t("player.pictureInPicture"),
        fullscreen: t("reader.fullscreen"),
        exitFullscreen: t("reader.exitFullscreen"),
      },
      viewer: {
        previous: t("viewer.previous"),
        next: t("viewer.next"),
        zoomIn: t("viewer.zoomIn"),
        zoomOut: t("viewer.zoomOut"),
        count: (number, total) => t("viewer.count", { number, total }),
      },
    }),
    [t],
  );
}
