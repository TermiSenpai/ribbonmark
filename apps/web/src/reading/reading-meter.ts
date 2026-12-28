import type { SessionInput } from "@app/api-contract";
import { effortOf } from "@app/content";
import { dayOf } from "../days.ts";

/** A pause longer than this is an open tab, not someone reading a long page. */
const MAX_PAUSE = 300;
/** What an abandoned page counts. */
const ABANDONED = 60;
/** Less than this is opening a chapter by mistake. */
const MIN_SECONDS = 10;
/** Nobody reads faster: what goes over it was scrolled past. */
const MAX_WORDS_PER_SECOND = 15;
/** Words that can be on screen at once. */
const MAX_SCREEN = 900;
const END = 0.999;
/** What has to be read of a chapter that was already finished to count it again. */
const READ_AGAIN = 0.5;

type Options = {
  chapter: { id: string; words: number; pages: number };
  save: (id: string, session: SessionInput, options?: { keepalive?: boolean }) => void;
  createId?: () => string;
  now?: () => Date;
};

/** Measures the time that is really spent reading a chapter, and how much of it is read. */
export class ReadingMeter {
  private readonly options: Required<Options>;
  private readonly effort: number;
  private id = "";
  private startedAt = new Date();
  private updatedAt = new Date();
  private seconds = 0;
  /** Seconds since the last sign of whoever reads. */
  private pause = 0;
  /** Part of the chapter that has been read, 0..1. */
  private share = 0;
  private finished = false;
  /** Furthest point reached by reading. */
  private mark = 0;
  /** Words that there has been time to read since the last ones. */
  private margin = 0;

  constructor(options: Options) {
    this.options = { createId: () => crypto.randomUUID(), now: () => new Date(), ...options };
    this.effort = Math.max(1, effortOf(options.chapter));
    this.begin();
  }

  private begin() {
    this.id = this.options.createId();
    this.startedAt = this.options.now();
    this.updatedAt = this.startedAt;
    this.seconds = 0;
    this.pause = 0;
    this.share = 0;
    this.finished = false;
  }

  /** Call it when the chapter opens and after every jump. */
  startAt(progress: number) {
    this.mark = progress;
    this.margin = 0;
  }

  /** Whoever reads moved, touched or pressed something. */
  touch() {
    this.seconds += this.pause <= MAX_PAUSE ? this.pause : ABANDONED;
    this.pause = 0;
  }

  /** Call it every second while the chapter is in view. Something that plays is as good as a sign. */
  tick(progress: number, isBusy = false) {
    const now = this.options.now();
    if (dayOf(now) !== dayOf(this.startedAt)) {
      this.touch();
      this.save();
      this.begin();
    }
    this.updatedAt = now;
    this.pause += 1;
    if (isBusy) this.touch();
    this.margin = Math.min(MAX_SCREEN, this.margin + MAX_WORDS_PER_SECOND);
    const read = Math.min((progress - this.mark) * this.effort, this.margin);
    if (read > 0) {
      this.share += read / this.effort;
      this.margin -= read;
      this.mark = progress;
    }
    if (progress >= END && this.share >= READ_AGAIN) this.finished = true;
  }

  /** The chapter has been marked as read by reaching its end. */
  finish() {
    this.finished = true;
  }

  save(options?: { keepalive?: boolean }) {
    const seconds = this.seconds + Math.min(this.pause, ABANDONED);
    if (seconds < MIN_SECONDS) return;
    const { id: chapterId, words, pages } = this.options.chapter;
    this.options.save(
      this.id,
      {
        chapterId,
        day: dayOf(this.startedAt),
        startedAt: this.startedAt.toISOString(),
        updatedAt: this.updatedAt.toISOString(),
        seconds,
        words: Math.round(words * this.share),
        pages: Math.round(pages * this.share),
        finished: this.finished,
      },
      options,
    );
  }
}
