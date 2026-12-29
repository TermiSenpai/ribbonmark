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
import { formatReadingTime } from "@app/i18n";
import {
  ChapterFrame,
  ChapterView,
  comicPages,
  hasAnimations,
  ReadingRuler,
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
  ReadingLine,
  SidePanel,
  Tabs,
  Toast,
  VoiceBar,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ALargeSmall,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Headphones,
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
import { datesText, readingOf } from "../connectors/activity.ts";
import { nextInSeries } from "../connectors/catalogue.ts";
import {
  chapterMeta,
  chapterName,
  coverOf,
  isUnread,
  readingTime,
  sectionsOf,
} from "../connectors/library.ts";
import { minutesLeft } from "../connectors/speed.ts";
import { dayOf } from "../days.ts";
import { readAgain } from "../library/read-again.ts";
import { useMedia } from "../library/use-media.ts";
import { WorkReview } from "../library/work-review.tsx";
import { AheadDialog } from "../reading/ahead-dialog.tsx";
import { type ComicLayout, comicLayout } from "../reading/comic.ts";
import { keysOf, sideOf } from "../reading/shortcuts.ts";
import type { ReadTarget } from "../reading/target.ts";
import { useAnimationsPaused, useMediaChoices } from "../reading/use-animations.ts";
import { useBars } from "../reading/use-bars.ts";
import { useChapterPosition } from "../reading/use-chapter-position.ts";
import { SLEEP_MINUTES, type SleepTimer, useNarrator } from "../reading/use-narrator.ts";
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
    // Started again, it has nothing to do with what was being read.
    return <OpenChapter key={chapter.data.resetAt} chapter={chapter.data} work={work.data} target={target} />;
  }
  if (!error) return null;
  const retry = () => {
    void chapter.refetch();
    void work.refetch();
  };
  return <Problem code={problemCode(error)} onRetry={retry} />;
}

const RETURN_OFFER_MS = 20_000;
/** Part of the screen that a key goes down or up in a text that is not in pages. */
const SCROLL_SHARE = 0.85;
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
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const article = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const labels = useReaderLabels();
  const { settings, change, ready } = useReaderSettings(work);
  const { preferences } = usePreferences();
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
  // The last one has no next to open.
  const finishesAt = preferences.finishesAt === "next" && !chapter.nextId ? "end" : preferences.finishesAt;
  const position = useChapterPosition(chapter, article, { frame, columns, look, finishesAt });
  const thumbs = useMemo(
    () => (inScreens ? comicPages(chapter.document) : []),
    [inScreens, chapter.document],
  );
  const bars = useBars();
  const fullscreen = useFullscreen();
  const [animationsPaused, setAnimationsPaused] = useAnimationsPaused(preferences);
  const { choices, pictureUrl } = useMediaChoices(preferences, comic ? "comic" : "text");
  const [sound, setSound] = useState<Sound | null>(null);
  const isAnimated = useMemo(() => hasAnimations(chapter.document), [chapter.document]);
  const noteWasOpen = useRef(false);
  const textTheme = settings.theme === "auto" ? (mode === "dark" ? "night" : "paper") : settings.theme;
  const theme = comic ? settings.backdrop : textTheme;
  const title = chapter.title ?? t("work.chapter", { number: chapter.number });
  const barsHidden = !bars.visible && panel === null;
  const describe = useCallback((alt: string) => t("voice.picture", { alt }), [t]);
  const voice = useNarrator({
    chapter,
    language: work.language,
    article,
    position,
    isReady: position.isReady && ready,
    describe: preferences.describesPictures ? describe : undefined,
    onHeard: (goesOn) => {
      if (preferences.finishesAt !== "never") position.finish();
      if (!goesOn || !chapter.nextId) return null;
      open(chapter.nextId);
      return chapter.nextId;
    },
  });
  const showNotes = useCallback(() => setPanel("notes"), []);
  const notes = useChapterNotes({
    chapter,
    work,
    article,
    position,
    target,
    isReady: position.isReady && ready,
    onWrite: showNotes,
    onSpeak: voice.isPossible ? voice.startAt : undefined,
  });
  useWakeLock(preferences.keepsScreenOn !== false);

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
  const [didFail, setFailed] = useState(false);
  const startAgain = async () => {
    const reopen = await position.close();
    try {
      const first = await readAgain(work.id);
      if (first && first !== chapter.id)
        await navigate({ to: "/read/$chapterId", params: { chapterId: first } });
      else await queryClient.invalidateQueries({ queryKey: queries.chapter(chapter.id).queryKey });
    } catch {
      reopen();
      setFailed(true);
    }
  };
  useEffect(() => {
    if (!canReturn) return;
    const timer = window.setTimeout(forgetOrigin, RETURN_OFFER_MS);
    return () => window.clearTimeout(timer);
  }, [canReturn, forgetOrigin]);

  const leaveFor = (id: string) => {
    if (finishesAt === "next" && id === chapter.nextId) position.finish();
    else position.saveNow();
  };
  const open = (id: string | null) => {
    if (!id) return;
    leaveFor(id);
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

  /** The keys for the next page and the one before also work where there are no pages. */
  const advance = (by: 1 | -1) => {
    if (columns !== 0) turn(by);
    else window.scrollBy({ top: by * SCROLL_SHARE * window.innerHeight });
  };
  const own = keysOf(preferences);
  const keys: Record<string, () => void> = {
    [own.contents]: () => toggle("contents"),
    [own.settings]: () => toggle("settings"),
    [own.animations]: () => isAnimated && setAnimationsPaused(!animationsPaused),
    [own.fullscreen]: () => fullscreen.supported && fullscreen.toggle(),
    [own.previousChapter]: () => open(chapter.previousId),
    [own.nextChapter]: () => open(chapter.nextId),
    [own.voice]: () => voice.isPossible && voice.toggle(),
    [own.bookmark]: notes.toggleBookmark,
    // The arrows go by the side they point to, and are always there.
    ...(!own.back.startsWith("arrow") && { [own.back]: () => advance(-1) }),
    ...(!own.forward.startsWith("arrow") && { [own.forward]: () => advance(1) }),
    n: () => notes.write() || toggle("notes"),
    c: notes.copy,
    delete: notes.removeActive,
    ...Object.fromEntries(markColors.map((color, index) => [`${index + 1}`, () => notes.paint(color)])),
    escape: () => notes.dismiss() || (panel ? setPanel(null) : bars.toggle()),
  };
  /** Only going forward and back repeats while the key is held down. */
  const press = useRef((_: string, __: boolean) => {});
  press.current = (key, isRepeated) => {
    if (!isRepeated || key === own.forward || key === own.back) keys[key]?.();
  };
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
      else press.current(key, event.repeat);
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
    const side = sideOf(place, preferences.touchZones);
    if (side === "forward") turn(1);
    else if (side) turnTo(side);
    else bars.toggle();
  };

  const percent = Math.round(position.progress * 100);
  const { pages } = position;
  const placeText =
    !pages || pages.isEnd
      ? t("reader.percent", { percent })
      : t(pages.from === pages.to ? "reader.page" : "reader.pagePair", pages);
  const left = minutesLeft(chapter, position.progress);
  const timeLeft = left === 0 ? t("reader.endReached") : t("reader.minutesLeft", { count: left });
  const { shownWhileReading = "nothing" } = preferences;
  const shown = {
    nothing: "",
    place: placeText,
    time: timeLeft,
    both: t("reader.placeAndTime", { place: placeText, time: timeLeft }),
  }[shownWhileReading];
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
        <Icon size="1.25rem" aria-hidden />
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
      {target.note === undefined && target.block === undefined && <AheadDialog chapter={chapter} />}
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
                {sound.playing ? <Pause size="1.25rem" aria-hidden /> : <Play size="1.25rem" aria-hidden />}
              </IconButton>
            )}
            {voice.isPossible && (
              <IconButton
                label={t("voice.read")}
                shortcut={own.voice}
                aria-pressed={voice.state !== null}
                onClick={voice.state ? voice.close : voice.toggle}
              >
                <Headphones size="1.25rem" aria-hidden />
              </IconButton>
            )}
            <IconButton
              label={t("reader.contents")}
              shortcut={own.contents}
              aria-expanded={panel !== null && panel !== "settings"}
              onClick={() => toggle("contents")}
            >
              <List size="1.25rem" aria-hidden />
            </IconButton>
            <IconButton
              label={t(notes.bookmarkInView ? "reader.removeBookmark" : "reader.bookmark")}
              shortcut={own.bookmark}
              onClick={notes.toggleBookmark}
            >
              <Bookmark size="1.25rem" fill={notes.bookmarkInView ? "currentColor" : "none"} aria-hidden />
            </IconButton>
            <IconButton
              label={t("reader.settings")}
              shortcut={own.settings}
              aria-expanded={panel === "settings"}
              onClick={() => toggle("settings")}
            >
              <ALargeSmall size="1.375rem" aria-hidden />
            </IconButton>
            {fullscreen.supported && (
              <IconButton
                className={styles.wideOnly}
                label={fullscreen.active ? t("reader.exitFullscreen") : t("reader.fullscreen")}
                shortcut={own.fullscreen}
                onClick={fullscreen.toggle}
              >
                {fullscreen.active ? (
                  <Minimize size="1.25rem" aria-hidden />
                ) : (
                  <Maximize size="1.25rem" aria-hidden />
                )}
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
          end={
            <End
              chapter={chapter}
              work={work}
              finished={position.finished}
              onAgain={position.toStart}
              onStartAgain={startAgain}
              onNext={leaveFor}
            />
          }
        >
          <ChapterView
            ref={article}
            document={chapter.document}
            title={title}
            eyebrow={chapter.title ? t("work.chapter", { number: chapter.number }) : undefined}
            language={work.language}
            labels={labels}
            assetUrl={assetUrl}
            pictureUrl={pictureUrl}
            choices={choices}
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
      {preferences.readingRuler && !comic && <ReadingRuler />}
      {barsHidden && shown && <ReadingLine>{shown}</ReadingLine>}
      <ReaderFooter
        hidden={barsHidden}
        progress={position.progress}
        progressText={placeText}
        remaining={direction === "rtl" ? t("reader.rightToLeft") : timeLeft}
        direction={direction}
        labels={{ position: t("reader.position"), previous: t("reader.previous"), next: t("reader.next") }}
        shortcuts={{ previous: own.previousChapter, next: own.nextChapter }}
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
      {voice.state && (
        <VoiceBar
          raised={!barsHidden}
          playing={voice.state.playing}
          title={t("voice.reading")}
          text={voice.state.failed ? t("voice.failed") : chapterName(chapter, t)}
          onToggle={voice.toggle}
          onSkip={voice.skip}
          rate={`${voice.rate.toLocaleString(i18n.language)}×`}
          onRate={voice.nextRate}
          onClose={voice.close}
          timer={{
            active: voice.timer !== null,
            options: ([null, ...SLEEP_MINUTES, "chapter"] as SleepTimer[]).map((value) => ({
              id: String(value),
              label:
                value === null
                  ? t("voice.timerOff")
                  : value === "chapter"
                    ? t("voice.timerChapter")
                    : t("voice.timerMinutes", { count: value }),
              checked: voice.timer === value,
              onSelect: () => voice.setTimer(value),
            })),
          }}
          labels={{
            bar: t("voice.bar"),
            play: t("voice.play"),
            pause: t("voice.pause"),
            previous: t("voice.previous"),
            next: t("voice.next"),
            rate: t("voice.rate", { rate: voice.rate.toLocaleString(i18n.language) }),
            timer: t("voice.timer"),
            close: t("voice.close"),
          }}
        />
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
                        leaveFor(item.id);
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
      {didFail && (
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
  onStartAgain,
  onNext,
}: {
  chapter: Chapter;
  work: WorkDetail;
  finished: boolean;
  onAgain: () => void;
  onStartAgain: () => void;
  onNext: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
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
  const isEnd = !next && (work.status !== "ongoing" || work.chapterCount === 1);
  const { data: sessions } = useQuery({
    ...queries.sessions({ workId: work.id }),
    enabled: isEnd && finished,
  });
  const reading = readingOf(sessions ?? [], chapter.resetAt);
  const last = isEnd
    ? {
        title: t("chapterEnd.completed", { title: work.title }),
        text:
          reading && percent === 100
            ? t("chapterEnd.dates", {
                dates: datesText(reading.from, reading.to, dayOf(new Date()), i18n.language),
                time: formatReadingTime(reading.seconds / 60, t),
              })
            : t("chapterEnd.halfway", { percent }),
      }
    : { title: t("chapterEnd.upToDate"), text: t("chapterEnd.upToDateText") };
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
                link={
                  <Link
                    to="/read/$chapterId"
                    params={{ chapterId: next.id }}
                    onClick={() => onNext(next.id)}
                  />
                }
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
            {isEnd && (
              <Button variant="ghost" onClick={onStartAgain}>
                {t("work.readAgain")}
              </Button>
            )}
            <ButtonLink variant="ghost" link={<Link to="/" />}>
              {t("chapterEnd.backToHome")}
            </ButtonLink>
          </>
        }
      >
        {isEnd && <WorkReview work={work} />}
      </ChapterEnd>
    </div>
  );
}
