import type { Chapter } from "@app/api-contract";
import type { Point } from "@app/reader";
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Narrator, type NarratorState, passageAt, passagesOf } from "./narrator.ts";
import type { useChapterPosition } from "./use-chapter-position.ts";
import { canSpeak, changeVoiceChoice, RATES, readVoiceChoice, say } from "./voices.ts";

/** When the voice goes off by itself: after some minutes, or at the end of the chapter. */
export type SleepTimer = number | "chapter" | null;
export const SLEEP_MINUTES = [15, 30, 45, 60];

/** What goes on from one chapter to the next. */
let carried: { chapterId: string; timer: SleepTimer; until: number | null } | null = null;

/** Reads the open chapter aloud, takes the page along and goes on with the next one. */
export function useNarrator({
  chapter,
  language,
  article,
  position,
  isReady,
  describe,
  onHeard,
}: {
  chapter: Chapter;
  language: string;
  article: RefObject<HTMLElement | null>;
  position: ReturnType<typeof useChapterPosition>;
  isReady: boolean;
  /** Puts words to a picture. Keep the same function while it says the same. */
  describe: ((alt: string) => string) | undefined;
  /** The chapter was heard to its end. If it has to go on, opens the next one and tells which it is. */
  onHeard: (goesOn: boolean) => string | null;
}) {
  const passages = useMemo(
    () => (canSpeak ? passagesOf(chapter.document, language, describe) : []),
    [chapter.document, language, describe],
  );
  const [state, setState] = useState<NarratorState | null>(null);
  const [rate, setRate] = useState(() => readVoiceChoice().rate);
  const [timer, setTimer] = useState<SleepTimer>(null);
  const until = useRef<number | null>(null);
  const latest = useRef({ position, onHeard, timer });
  latest.current = { position, onHeard, timer };

  const narrator = useMemo(
    () =>
      new Narrator({
        passages,
        say: (text, finish) => say(text, language, finish),
        onChange: (next) => {
          setState(next);
          if (next.playing || until.current === null || Date.now() < until.current) return;
          // It has done its work.
          until.current = null;
          setTimer(null);
        },
        onEnd: () => {
          const { timer: chosen, onHeard: leave } = latest.current;
          const chapterId = leave(chosen !== "chapter");
          if (chapterId) carried = { chapterId, timer: chosen, until: until.current };
          else setState(null);
        },
      }),
    [passages, language],
  );
  useEffect(() => () => narrator.pause(), [narrator]);

  // It comes from the chapter before.
  useEffect(() => {
    if (!isReady || !carried) return;
    const { chapterId, timer: chosen, until: time } = carried;
    carried = null;
    if (chapterId !== chapter.id) return;
    setTimer(chosen);
    until.current = time;
    narrator.stopAt(time);
    narrator.play(0);
  }, [isReady, chapter.id, narrator]);

  const passage = state ? passages[state.index] : undefined;
  const isOn = state !== null;
  /** Whoever looked for another part of the chapter meanwhile is not taken away from it. */
  const before = useRef<Point | null>(null);
  useEffect(() => {
    if (!isOn || !passage) {
      before.current = null;
      return;
    }
    const block = article.current?.querySelector<HTMLElement>(
      `[data-block-id="${CSS.escape(passage.blockId)}"]`,
    );
    if (block) block.dataset.speaking = "";
    const point = { blockId: passage.blockId, charOffset: passage.start };
    const { position: place } = latest.current;
    if (!before.current || place.isInView(before.current)) place.follow(point);
    before.current = point;
    return () => {
      if (block) delete block.dataset.speaking;
    };
  }, [isOn, passage, article]);

  const startAt = useCallback(
    (point: Point | null) => narrator.play(passageAt(chapter.document, passages, point)),
    [narrator, chapter.document, passages],
  );
  return {
    /** There is something to say and with what. */
    isPossible: passages.length > 0,
    state,
    startAt,
    toggle: () => {
      if (!state) startAt(latest.current.position.currentPoint());
      else if (state.playing) narrator.pause();
      else narrator.play();
    },
    skip: (by: 1 | -1) => narrator.skip(by),
    close: () => {
      narrator.pause();
      setState(null);
      setTimer(null);
      narrator.stopAt(null);
    },
    rate,
    nextRate: () => {
      const next = RATES[(RATES.indexOf(rate) + 1) % RATES.length]!;
      changeVoiceChoice({ rate: next });
      setRate(next);
      // The voice cannot change its pace halfway.
      if (state?.playing) narrator.play();
    },
    timer,
    setTimer: (value: SleepTimer) => {
      setTimer(value);
      until.current = typeof value === "number" ? Date.now() + value * 60_000 : null;
      narrator.stopAt(until.current);
    },
  };
}
