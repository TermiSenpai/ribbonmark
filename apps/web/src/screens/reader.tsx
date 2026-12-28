import { assetUrl, type Chapter, type WorkDetail } from "@app/api-contract";
import { ChapterView, minutesToRead, type ReaderLabels, typographyStyle } from "@app/reader";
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
  Toast,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ALargeSmall, List, Maximize, Minimize } from "lucide-react";
import { type MouseEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { queries, queryClient } from "../api.ts";
import { useColorMode } from "../color-mode.ts";
import { chapterName, coverOf, isUnread, readingTime } from "../connectors/library.ts";
import { useBars } from "../reading/use-bars.ts";
import { useChapterPosition } from "../reading/use-chapter-position.ts";
import { useReaderSettings } from "../reading/use-reader-settings.ts";
import { useFullscreen, useWakeLock } from "../reading/use-screen.ts";
import { Problem, problemCode } from "./problem.tsx";
import styles from "./reader.module.css";
import { ReaderSettingsForm } from "./reader-settings-form.tsx";

export function ReaderScreen({ chapterId }: { chapterId: string }) {
  const chapter = useQuery(queries.chapter(chapterId));
  const work = useQuery({ ...queries.work(chapter.data?.workId ?? ""), enabled: chapter.data !== undefined });
  const error = chapter.error ?? work.error;
  if (chapter.data && work.data && (chapter.isFetchedAfterMount || chapter.isError)) {
    return <OpenChapter chapter={chapter.data} work={work.data} />;
  }
  if (!error) return null;
  const retry = () => {
    void chapter.refetch();
    void work.refetch();
  };
  return <Problem code={problemCode(error)} onRetry={retry} />;
}

const RETURN_OFFER_MS = 20_000;

function OpenChapter({ chapter, work }: { chapter: Chapter; work: WorkDetail }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const article = useRef<HTMLElement>(null);
  const labels = useReaderLabels();
  const { settings, change, ready } = useReaderSettings(work);
  const { mode } = useColorMode();
  const position = useChapterPosition(chapter, article);
  const bars = useBars();
  const fullscreen = useFullscreen();
  const [panel, setPanel] = useState<"contents" | "settings" | null>(null);
  const theme = settings.theme === "auto" ? (mode === "dark" ? "night" : "paper") : settings.theme;
  const title = chapter.title ?? t("work.chapter", { number: chapter.number });
  const barsHidden = !bars.visible && panel === null;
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
  const toggle = (name: "contents" | "settings") => setPanel((current) => (current === name ? null : name));

  const keys: Record<string, () => void> = {
    t: () => toggle("contents"),
    a: () => toggle("settings"),
    f: () => fullscreen.supported && fullscreen.toggle(),
    "[": () => open(chapter.previousId),
    "]": () => open(chapter.nextId),
    escape: () => (panel ? setPanel(null) : bars.toggle()),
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
      event.target.closest("a, button, summary, audio, video, input, dialog");
    if (!onControl && !window.getSelection()?.toString()) bars.toggle();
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
            <IconButton
              label={t("reader.contents")}
              shortcut="t"
              aria-expanded={panel === "contents"}
              onClick={() => toggle("contents")}
            >
              <List size={20} aria-hidden />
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
      <main className={styles.page} data-ready={position.isReady && ready} onClick={handleTap}>
        <ChapterView
          ref={article}
          document={chapter.document}
          title={title}
          eyebrow={chapter.title ? t("work.chapter", { number: chapter.number }) : undefined}
          language={work.language}
          labels={labels}
          assetUrl={assetUrl}
        />
        <End chapter={chapter} work={work} finished={position.finished} onAgain={position.toStart} />
      </main>
      <ReaderFooter
        hidden={barsHidden}
        besidePanel={panel !== null}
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
          <ReaderSettingsForm settings={{ ...settings, theme }} onChange={change} />
        </SidePanel>
      )}
      {panel === "contents" && (
        <SidePanel title={t("reader.contents")} closeLabel={t("reader.close")} onClose={() => setPanel(null)}>
          <ChapterList
            labels={{ finished: t("work.finished"), isNew: t("work.new"), progress: t("work.progress") }}
            items={work.chapters.map((item) => ({
              id: item.id,
              title: chapterName(item, t),
              meta: readingTime(item.words, t),
              progress: item.id === chapter.id ? position.progress : item.progress,
              finished: item.id === chapter.id ? position.finished : item.finished,
              isNew:
                item.id !== chapter.id && isUnread(item) && work.newChapters.some(({ id }) => id === item.id),
              current: item.id === chapter.id,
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
        </SidePanel>
      )}
      {position.canReturn ? (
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
      )}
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
      openImage: t("content.openImage"),
      close: t("reader.close"),
      footnotes: t("content.footnotes"),
      backToText: t("content.backToText"),
      footnote: (number) => t("content.footnote", { number }),
      callout: {
        letter: t("content.letter"),
        chat: t("content.chat"),
        system: t("content.system"),
        "author-note": t("content.author-note"),
        spoiler: t("content.showSpoiler"),
        details: t("content.details"),
      },
    }),
    [t],
  );
}
