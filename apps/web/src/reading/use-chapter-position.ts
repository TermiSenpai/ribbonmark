import type { Chapter, PositionInput } from "@app/api-contract";
import {
  allBlocks,
  type ContentDocument,
  childBlocks,
  createLocator,
  effortOf,
  type Locator,
  resolveLocator,
} from "@app/content";
import {
  isPaged,
  type PagesInView,
  PageTracker,
  type Place,
  type Point,
  PositionTracker,
  ReadingCredit,
  ScreenTracker,
} from "@app/reader";
import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { now, positions, queries, queryClient, sessions } from "../api.ts";
import { ReadingMeter } from "./reading-meter.ts";

/** Long enough not to save while scrolling, short enough not to lose the line. */
const SAVE_DELAY_MS = 800;
/** How often what is being read is written down. */
const SESSION_EVERY_MS = 30_000;
/** Opening a chapter by mistake does not change what you were reading. */
const OPENED_DELAY_MS = 4000;

const pointOf = (document: ContentDocument, locator: Locator) => {
  const found = resolveLocator(document, locator);
  if (!found) return null;
  const { precision, ...point } = found;
  return { point, isApproximate: precision === "approximate" };
};

/** How the chapter is laid out: in columns that are pages, in screens of pictures, or down the page. */
export type Layout = {
  frame: RefObject<HTMLElement | null>;
  columns: 0 | 1 | 2 | "screens";
  /** Changes with whatever moves the text, such as the size of the letters. */
  look: string;
  /** When the chapter counts as read. At its end if nothing else is said. */
  finishesAt?: "end" | "next" | "never" | undefined;
};

/** What is heard goes no lower than this part of the screen: the bar of the voice would cover it. */
const HEARD = 0.6;

/** Takes the reader to where they were, follows them and saves the place. */
export function useChapterPosition(
  chapter: Chapter,
  article: RefObject<HTMLElement | null>,
  { frame, columns, look, finishesAt = "end" }: Layout,
) {
  const [progress, setProgress] = useState(0);
  const [finished, setFinished] = useState(chapter.position?.finished ?? false);
  const [isReady, setReady] = useState(false);
  const [isApproximate, setApproximate] = useState(false);
  const [origin, setOrigin] = useState<Point | null>(null);
  const [pages, setPages] = useState<PagesInView | null>(null);
  const tracker = useRef<Place | null>(null);
  /** What was being read when the layout changed. */
  const kept = useRef<{ point: Point | null } | null>(null);
  const credit = useRef<ReadingCredit | null>(null);
  const meter = useRef<ReadingMeter | null>(null);
  const timer = useRef(0);
  const lastSaved = useRef<PositionInput | null>(null);
  const isClosed = useRef(false);
  /** The chapter on screen, for callbacks that outlive a render. */
  const latest = useRef({ chapter, finished });
  latest.current = { chapter, finished };

  const save = useCallback((options?: { keepalive?: boolean }) => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    if (isClosed.current) return Promise.resolve();
    const { chapter: current, finished: isFinished } = latest.current;
    const point = tracker.current?.current() ?? firstPoint(current.document);
    if (!point) return Promise.resolve();
    const position: PositionInput = {
      locator: createLocator({
        document: current.document,
        chapterId: current.id,
        contentRevision: current.revision,
        ...point,
      }),
      readAt: now().toISOString(),
      finished: isFinished,
    };
    lastSaved.current = position;
    return positions
      .save(position, { ...options, workId: current.workId })
      .then(() => queryClient.invalidateQueries({ queryKey: ["works"] }));
  }, []);

  const saveSoon = useCallback(
    (delay = SAVE_DELAY_MS) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(save, delay);
    },
    [save],
  );

  // Before the first paint of the chapter it is hidden; it shows once the letters are loaded and the place is found.
  useLayoutEffect(() => {
    const element = article.current;
    if (!element) return;
    let cancelled = false;
    const show = () => {
      setProgress(follow.progress());
      setPages(isPaged(follow) ? follow.pages() : null);
    };
    const move = () => {
      show();
      saveSoon();
    };
    const box = frame.current;
    let follow: Place;
    if (!box || columns === 0) follow = new PositionTracker(element, move);
    else if (columns === "screens") follow = new ScreenTracker(element, box, move);
    else follow = new PageTracker(element, box, columns, move);
    tracker.current = follow;
    const close = () => {
      if (kept.current) kept.current = { point: follow.current() };
      follow.destroy();
      tracker.current = null;
    };
    if (kept.current) {
      follow.goTo(kept.current.point);
      show();
      return close;
    }
    credit.current = new ReadingCredit(effortOf(latest.current.chapter));

    const start = async () => {
      await loadFonts(element);
      if (cancelled) return;
      const { chapter: opened } = latest.current;
      const saved = positions.latest(opened.id, opened.position, opened.resetAt);
      const found = saved && pointOf(opened.document, saved.locator);
      follow.goTo(found?.point ?? null);
      lastSaved.current = saved;
      credit.current?.startAt(follow.progress());
      meter.current?.startAt(follow.progress());
      if (saved?.finished) setFinished(true);
      setApproximate(found?.isApproximate ?? false);
      kept.current = { point: null };
      show();
      setReady(true);
      saveSoon(OPENED_DELAY_MS);
    };
    void start();
    return () => {
      cancelled = true;
      close();
    };
  }, [article, frame, columns, saveSoon]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: with another look the same line has another place.
  useLayoutEffect(() => {
    const follow = tracker.current;
    if (!follow || !kept.current) return;
    follow.goTo(follow.current());
    setProgress(follow.progress());
    setPages(isPaged(follow) ? follow.pages() : null);
  }, [look]);

  // The author changed the text while it was open: find the same place in the new one.
  const shownRevision = useRef(chapter.revision);
  useLayoutEffect(() => {
    if (shownRevision.current === chapter.revision) return;
    shownRevision.current = chapter.revision;
    const saved = lastSaved.current;
    const here = tracker.current?.current();
    if (!saved || !here) return;
    // The exact point if its block is still there; otherwise what was last saved helps to find it.
    const stillThere = article.current?.querySelector(`[data-block-id="${CSS.escape(here.blockId)}"]`);
    const found = stillThere
      ? { point: here, isApproximate: false }
      : pointOf(chapter.document, saved.locator);
    if (!found) return;
    tracker.current?.goTo(found.point);
    setApproximate(found.isApproximate);
    setProgress(tracker.current?.progress() ?? 0);
    setPages(tracker.current && isPaged(tracker.current) ? tracker.current.pages() : null);
  }, [chapter, article]);

  const finish = useCallback(() => {
    if (latest.current.finished) return;
    latest.current.finished = true;
    meter.current?.finish();
    meter.current?.save();
    setFinished(true);
    void save();
  }, [save]);

  useEffect(() => {
    if (!isReady || finished) return;
    const tick = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      credit.current?.tick(1);
      if (finishesAt === "end" && (tracker.current?.progress() ?? 0) >= 0.999 && credit.current?.isEarned())
        finish();
    }, 1000);
    return () => window.clearInterval(tick);
  }, [isReady, finished, finishesAt, finish]);

  useEffect(() => {
    if (!isReady) return;
    const reading = new ReadingMeter({
      chapter: latest.current.chapter,
      save: (id, session, options) =>
        void sessions
          .save(id, session, options)
          .then(() =>
            queryClient.invalidateQueries({ queryKey: [...queries.activity.queryKey, "sessions"] }),
          ),
    });
    reading.startAt(tracker.current?.progress() ?? 0);
    meter.current = reading;
    const touch = () => reading.touch();
    const tick = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      reading.tick(tracker.current?.progress() ?? 0, isPlaying(article.current));
    }, 1000);
    const write = window.setInterval(() => reading.save(), SESSION_EVERY_MS);
    const leave = () => {
      if (document.visibilityState !== "hidden") return;
      reading.touch();
      reading.save({ keepalive: true });
    };
    const signs = ["pointerdown", "pointermove", "wheel", "touchmove", "keydown"] as const;
    for (const sign of signs) window.addEventListener(sign, touch, { passive: true });
    document.addEventListener("visibilitychange", leave);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(write);
      for (const sign of signs) window.removeEventListener(sign, touch);
      document.removeEventListener("visibilitychange", leave);
      meter.current = null;
      reading.touch();
      reading.save({ keepalive: true });
    };
  }, [isReady, article]);

  useEffect(() => {
    const leave = () => {
      if (timer.current && document.visibilityState === "hidden") save({ keepalive: true });
    };
    const close = () => {
      if (timer.current) save({ keepalive: true });
    };
    document.addEventListener("visibilitychange", leave);
    window.addEventListener("pagehide", close);
    return () => {
      document.removeEventListener("visibilitychange", leave);
      window.removeEventListener("pagehide", close);
    };
  }, [save]);

  const jump = (move: (follow: Place) => void) => {
    const follow = tracker.current;
    if (!follow) return;
    move(follow);
    setProgress(follow.progress());
    setPages(isPaged(follow) ? follow.pages() : null);
    credit.current?.startAt(follow.progress());
    meter.current?.startAt(follow.progress());
    saveSoon();
  };

  /** A jump that offers to come back. */
  const jumpAway = (move: (follow: Place) => void) => {
    const here = tracker.current?.current() ?? firstPoint(chapter.document);
    setOrigin((before) => before ?? here);
    jump(move);
  };

  return {
    progress,
    /** Only when the chapter is laid out in pages. */
    pages,
    /** For turning pages: its name says whether there is anything to turn. */
    paged: () => (tracker.current && isPaged(tracker.current) ? tracker.current : null),
    finished,
    isReady,
    isApproximate,
    dismissApproximate: () => setApproximate(false),
    /** Where the reader was before the first of a series of jumps. */
    canReturn: origin !== null,
    forgetOrigin: useCallback(() => setOrigin(null), []),
    /** Block being read, to know in which part of the chapter it is. */
    currentBlockId: tracker.current?.current()?.blockId ?? null,
    goToBlock: (blockId: string) => jumpAway((follow) => follow.goTo({ blockId, charOffset: 0 })),
    goToPoint: (point: Point) => jumpAway((follow) => follow.goTo(point)),
    currentPoint: () => tracker.current?.current() ?? firstPoint(chapter.document),
    isInView: (point: Point) => tracker.current?.isInView(point) ?? false,
    /** Turns a page. False when there are no more. */
    turn: (by: 1 | -1, animate: boolean) => {
      const follow = tracker.current;
      if (!follow || !isPaged(follow)) return false;
      return follow.turn(by, { animate });
    },
    /** Enlarges the page of pictures on screen. Zero leaves it whole. */
    zoom: (factor: number) => {
      if (tracker.current instanceof ScreenTracker) tracker.current.zoom(factor);
    },
    /** Moves inside a page that does not fit. False when there is nothing more in that direction. */
    scroll: (share: number) => tracker.current instanceof ScreenTracker && tracker.current.scroll(share),
    /** Goes along with the voice that reads. It is no jump: what is heard is read. */
    follow: (point: Point) => {
      const follow = tracker.current;
      if (!follow || follow.isInView(point, HEARD)) return;
      follow.goTo(point);
      setProgress(follow.progress());
      setPages(isPaged(follow) ? follow.pages() : null);
      saveSoon();
    },
    seek: (value: number) => jumpAway((follow) => follow.seek(value)),
    returnToOrigin: () => {
      if (origin) jump((follow) => follow.goTo(origin));
      setOrigin(null);
    },
    toStart: () => jump((follow) => follow.goTo(firstPoint(chapter.document))),
    /** Counts it as read, wherever it is. */
    finish,
    /** Saves now, for when the chapter is about to be left. */
    saveNow: () => {
      if (timer.current) void save();
    },
    /** Saves for the last time, because this reading is over. What it returns undoes it. */
    close: async () => {
      await save();
      isClosed.current = true;
      return () => {
        isClosed.current = false;
      };
    },
  };
}

/** A video, or a sound that lasts, says that there is someone there as much as a touch does. */
const isPlaying = (article: HTMLElement | null) =>
  globalThis.speechSynthesis?.speaking ||
  [...(article?.querySelectorAll<HTMLMediaElement>("video, audio") ?? [])].some((media) => !media.paused);

function firstPoint(document: ContentDocument): Point | null {
  const first = allBlocks(document).find((block) => childBlocks(block).length === 0);
  return first ? { blockId: first.id, charOffset: 0 } : null;
}

/** With a substitute letter every line would be measured in the wrong place. */
async function loadFonts(element: HTMLElement) {
  const { fontFamily } = getComputedStyle(element);
  const styles = ["", "italic ", "600 "];
  const timeout = new Promise((resolve) => setTimeout(resolve, 2500));
  const loads = Promise.all(styles.map((style) => document.fonts.load(`${style}19px ${fontFamily}`, "aá—¿")));
  await Promise.race([loads, timeout]).catch(() => undefined);
}
