import {
  assetUrl,
  type Chapter,
  markColors,
  sizedUrl,
  sliceHeight,
  sliceUrl,
  stillUrl,
  type WorkDetail,
} from "@app/api-contract";
import { effortOf, type WorkKind } from "@app/content";
import {
  ChapterFrame,
  ChapterView,
  comicPages,
  hasAnimations,
  minutesToRead,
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
  PageGrid,
  ReaderBar,
  ReaderFooter,
  SidePanel,
  Tabs,
  Toast,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ALargeSmall,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  List,
  Maximize,
  Minimize,
  Pause,
  Play,
} from "lucide-react";
import {
  type CSSProperties,
  type MouseEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { queries, queryClient, usePreferences } from "../api.ts";
import { useColorMode } from "../color-mode.ts";
import { nextInSeries } from "../connectors/catalogue.ts";
import {
  chapterMeta,
  chapterName,
  coverOf,
  isUnread,
  readingTime,
  sectionsOf,
} from "../connectors/library.ts";
import { useMedia } from "../library/use-media.ts";
import { type ComicLayout, comicLayout } from "../reading/comic.ts";
import type { ReadTarget } from "../reading/target.ts";
import { useAnimationsPaused } from "../reading/use-animations.ts";
import { useBars } from "../reading/use-bars.ts";
import { useChapterPosition } from "../reading/use-chapter-position.ts";
import { useReaderLabels } from "../reading/use-reader-labels.ts";
import { useReaderSettings } from "../reading/use-reader-settings.ts";
import { useFullscreen, useWakeLock } from "../reading/use-screen.ts";
import { useSwipe } from "../reading/use-swipe.ts";
import { useChapterNotes } from "./chapter-notes.tsx";
import { Problem, problemCode } from "./problem.tsx";
import styles from "./reader.module.css";
import { ReaderSettingsForm } from "./reader-settings-form.tsx";

export function ReaderScreen({ chapterId, target }: { chapterId: string; target: ReadTarget }) {
  const chapter = useQuery(queries.chapter(chapterId));
  const work = useQuery({ ...queries.work(chapter.data?.workId ?? ""), enabled: chapter.data !== undefined });
  const error = chapter.error ?? work.error;
  if (chapter.data && work.data && (chapter.isFetchedAfterMount || chapter.isError)) {
    return <OpenChapter chapter={chapter.data} work={work.data} target={target} />;
  }
  if (!error) return null;
  const retry = () => {
    void chapter.refetch();
    void work.refetch();
  };
  return <Problem code={problemCode(error)} onRetry={retry} />;
}

const RETURN_OFFER_MS = 20_000;
/** Part of the screen at each side that turns the page. The rest is for the bars. */
const SIDE = 0.3;
/** Part of a tall page that each key goes down or up. */
const SCROLLING_KEYS: Record<string, number> = { arrowdown: 0.15, arrowup: -0.15 };
const ZOOM_KEYS: Record<string, number> = { "+": 1.25, "-": 0.8, "0": 0 };
const slices = { height: sliceHeight, url: sliceUrl };
const TURNING_KEYS: Record<string, 1 | -1> = {
  pagedown: 1,
  pageup: -1,
  " ": 1,
};

function OpenChapter({ chapter, work, target }: { chapter: Chapter; work: WorkDetail; target: ReadTarget }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const article = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const labels = useReaderLabels();
  const { settings, change, ready } = useReaderSettings(work);
  const { mode } = useColorMode();
  const [panel, setPanel] = useState<"contents" | "pages" | "notes" | "settings" | null>(null);
  // Beside the panel, or on a phone, two pages would be two strips.
  const fitsTwo = useMedia(panel ? "(width >= 84rem)" : "(width >= 60rem)");
  const fitsTwoPictures = useMedia(
    panel
      ? "(width < 64rem) and (aspect-ratio >= 5/4), (width >= 75rem) and (aspect-ratio >= 4/3)"
      : "(aspect-ratio >= 5/4)",
  );
  const comicKey = JSON.stringify(comicLayout(chapter.document, work, settings, fitsTwoPictures));
  // The same object while it says the same, so that the pages are not drawn again.
  const comic = useMemo((): ComicLayout | null => JSON.parse(comicKey), [comicKey]);
  const inScreens = comic?.look.kind === "pages";
  const direction = comic?.direction ?? "ltr";
  const flowColumns = settings.turning === "scroll" ? 0 : settings.turning === "spread" && fitsTwo ? 2 : 1;
  const comicColumns = inScreens ? "screens" : 0;
  const columns = comic ? comicColumns : flowColumns;
  const look = JSON.stringify(settings) + comicKey;
  const position = useChapterPosition(chapter, article, { frame, columns, look });
  const thumbs = useMemo(
    () => (inScreens ? comicPages(chapter.document) : []),
    [inScreens, chapter.document],
  );
  const bars = useBars();
  const fullscreen = useFullscreen();
  const [animationsPaused, setAnimationsPaused] = useAnimationsPaused();
  const [sound, setSound] = useState<Sound | null>(null);
  const isAnimated = useMemo(() => hasAnimations(chapter.document), [chapter.document]);
  const noteWasOpen = useRef(false);
  const textTheme = settings.theme === "auto" ? (mode === "dark" ? "night" : "paper") : settings.theme;
  const theme = comic ? settings.backdrop : textTheme;
  const title = chapter.title ?? t("work.chapter", { number: chapter.number });
  const barsHidden = !bars.visible && panel === null;
  const showNotes = useCallback(() => setPanel("notes"), []);
  const notes = useChapterNotes({
    chapter,
    work,
    article,
    position,
    target,
    isReady: position.isReady && ready,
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
  const toggle = (name: "contents" | "settings" | "notes") =>
    setPanel((current) => (current === name ? null : name));

  const turn = (by: 1 | -1, animate = false) => {
    notes.dismiss();
    const isLast = position.pages?.isEnd && by === 1;
    if (!position.turn(by, animate) && isLast) open(chapter.nextId);
  };
  /** Which side comes next depends on how the work is read. */
  const turnTo = (side: "left" | "right") => turn((side === "right") === (direction === "ltr") ? 1 : -1);
  const swipe = useSwipe(position.paged, direction, (by) => turn(by, true));

  const goToSection = (blockId: string) => {
    uncover();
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
  /** Tells whether the key was for the pages. What has the focus goes first. */
  const turnWithKey = useRef((_: KeyboardEvent, __: string): boolean => false);
  turnWithKey.current = (event, key) => {
    if (columns === 0 || !(event.target instanceof Element)) return false;
    const isArrow = key.startsWith("arrow");
    if (event.target.closest("input, dialog, [data-player], [role=tablist]")) return false;
    if (!isArrow && event.target.closest("a, button, summary")) return false;
    if (key === "home" || key === "end") position.seek(key === "home" ? 0 : 1);
    else if (key === "arrowright" || key === "arrowleft") turnTo(key === "arrowright" ? "right" : "left");
    else if (key in TURNING_KEYS) {
      const by = key === " " && event.shiftKey ? -1 : TURNING_KEYS[key]!;
      if (!position.scroll(by * 0.9)) turn(by);
    } else if (inScreens && key in SCROLLING_KEYS) position.scroll(SCROLLING_KEYS[key]!);
    else if (inScreens && key in ZOOM_KEYS) position.zoom(ZOOM_KEYS[key]!);
    else return false;
    return true;
  };
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof Element &&
        event.target.closest("select, textarea, input:not([type=range], [type=radio])");
      // The image viewer and the sheet on phones close by themselves.
      const covered = document.querySelector("dialog:modal") !== null;
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || typing || covered)
        return;
      const key = event.key.toLowerCase();
      if (turnWithKey.current(event, key)) event.preventDefault();
      else if (!event.repeat) latestKeys.current[key]?.();
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);

  const handleTap = (event: MouseEvent) => {
    const onControl =
      event.target instanceof Element &&
      event.target.closest("a, button, summary, input, dialog, mark, [role=toolbar], [data-player]");
    if (onControl || noteWasOpen.current || swipe.wasSwipe.current || window.getSelection()?.toString())
      return;
    if (notes.dismiss()) return;
    const box = frame.current?.getBoundingClientRect();
    const place = columns !== 0 && box ? (event.clientX - box.left) / box.width : 0.5;
    if (place < SIDE) turnTo("left");
    else if (place > 1 - SIDE) turnTo("right");
    else bars.toggle();
  };

  const percent = Math.round(position.progress * 100);
  const { pages } = position;
  const placeText =
    !pages || pages.isEnd
      ? t("reader.percent", { percent })
      : t(pages.from === pages.to ? "reader.page" : "reader.pagePair", pages);
  const minutesLeft = minutesToRead(effortOf(chapter) * (1 - position.progress));
  const timeLeft =
    minutesLeft === 0 ? t("reader.endReached") : t("reader.minutesLeft", { count: minutesLeft });
  const { brightness, contrast, greyscale } = settings;
  const isRetouched = brightness !== 100 || contrast !== 100 || greyscale;
  const filter = `brightness(${brightness}%) contrast(${contrast}%) grayscale(${greyscale ? 1 : 0})`;
  const arrow = (side: "left" | "right") => {
    const isNext = (side === "right") === (direction === "ltr");
    const Icon = side === "right" ? ChevronRight : ChevronLeft;
    return (
      <IconButton
        className={cx(styles.arrow, styles[side])}
        tone="filled"
        label={t(isNext ? "reader.nextPage" : "reader.previousPage")}
        onClick={() => turnTo(side)}
      >
        <Icon size={20} aria-hidden />
      </IconButton>
    );
  };

  return (
    <div
      className={cx(styles.reader, panel && styles.withPanel)}
      style={
        {
          ...typographyStyle(settings),
          ...(isRetouched && { "--picture-filter": filter }),
        } as CSSProperties
      }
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
              aria-expanded={panel !== null && panel !== "settings"}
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
        data-paged={columns !== 0 || undefined}
        data-comic={comic?.look.kind}
        data-whole={(inScreens && barsHidden) || undefined}
        {...swipe.handlers}
        onPointerDownCapture={() => {
          // A tap that closes a footnote does nothing else.
          noteWasOpen.current = document.querySelector("[popover]:popover-open") !== null;
        }}
        onClick={handleTap}
      >
        <ChapterFrame
          ref={frame}
          columns={columns}
          direction={inScreens ? direction : undefined}
          end={<End chapter={chapter} work={work} finished={position.finished} onAgain={position.toStart} />}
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
            comic={comic?.look}
            slices={slices}
            marks={notes.marks}
            onMark={notes.onMark}
          />
        </ChapterFrame>
        {inScreens && !barsHidden && (
          <>
            {arrow("left")}
            {arrow("right")}
          </>
        )}
      </main>
      <ReaderFooter
        hidden={barsHidden}
        progress={position.progress}
        progressText={placeText}
        remaining={direction === "rtl" ? t("reader.rightToLeft") : timeLeft}
        direction={direction}
        labels={{ position: t("reader.position"), previous: t("reader.previous"), next: t("reader.next") }}
        onSeek={position.seek}
        onPrevious={chapter.previousId ? () => open(chapter.previousId) : undefined}
        onNext={chapter.nextId ? () => open(chapter.nextId) : undefined}
      />
      {panel === "settings" && (
        <SidePanel title={t("reader.settings")} closeLabel={t("reader.close")} onClose={() => setPanel(null)}>
          <ReaderSettingsForm
            settings={{ ...settings, theme: textTheme }}
            kind={work.kind as WorkKind}
            comic={comic}
            animations={isAnimated ? { paused: animationsPaused, onChange: setAnimationsPaused } : undefined}
            onChange={change}
          />
        </SidePanel>
      )}
      {notes.bar}
      {panel !== null && panel !== "settings" && (
        <SidePanel title={t("reader.thisWork")} closeLabel={t("reader.close")} onClose={() => setPanel(null)}>
          <Tabs
            label={t("reader.thisWork")}
            tabs={[
              { id: "contents", label: t("work.contents") },
              ...(inScreens ? [{ id: "pages" as const, label: t("reader.pages") }] : []),
              { id: "notes", label: t("reader.notes") },
            ]}
            value={panel}
            onChange={setPanel}
          >
            {panel === "notes" && notes.list(uncover)}
            {panel === "pages" && (
              <PageGrid
                pages={thumbs.map(({ blockId, fraction, picture }, index) => ({
                  id: `${blockId}/${fraction}`,
                  number: index + 1,
                  label: t("reader.pageNumber", { number: index + 1 }),
                  src: picture && sizedUrl(picture.src, 320),
                  current: pages !== null && !pages.isEnd && index + 1 >= pages.from && index + 1 <= pages.to,
                  onOpen: () => {
                    uncover();
                    position.goToPoint({ blockId, charOffset: 0, blockFraction: fraction });
                  },
                }))}
              />
            )}
            {panel === "contents" && (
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
              <Button variant="ghost" onClick={() => position.returnToOrigin()}>
                {t("reader.returnBack")}
              </Button>
            }
          >
            {placeText}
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
  const { data: works } = useQuery(queries.works);
  const { preferences, isLoaded } = usePreferences();
  const next = work.chapters.find((item) => item.id === chapter.nextId);
  const offersBook =
    !next && isLoaded && work.series !== null && !preferences.endingSeries?.includes(work.series);
  const book = offersBook ? nextInSeries(work, works ?? []) : undefined;
  const read = work.chapters.reduce(
    (sum, item) =>
      sum + effortOf(item) * (item.finished || (item.id === chapter.id && finished) ? 1 : item.progress),
    0,
  );
  const percent = effortOf(work) === 0 ? 0 : Math.round((read / effortOf(work)) * 100);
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
          (next && {
            meta: t("chapterEnd.next", { time: readingTime(next, t) }),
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
          }) ??
          (book && {
            meta: t("chapterEnd.nextBook", { time: readingTime(book, t) }),
            title: book.title,
            cover: coverOf(book),
            action: (
              <ButtonLink
                variant="primary"
                size="lg"
                link={<Link to="/works/$workId" params={{ workId: book.id }} />}
              >
                {t("chapterEnd.startNext")}
              </ButtonLink>
            ),
          })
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
