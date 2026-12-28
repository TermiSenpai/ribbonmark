export const WORDS_PER_MINUTE = 230;
/** Fast readers and people who skim still count; a jump does not. */
const MIN_SHARE_OF_TIME = 0.25;

export function minutesToRead(words: number): number {
  return words <= 0 ? 0 : Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

/** Tells apart reaching the end by reading from landing there. */
export class ReadingCredit {
  private readonly words: number;
  private needed = Number.POSITIVE_INFINITY;
  private seconds = 0;

  constructor(words: number) {
    this.words = words;
  }

  /** Call it when the chapter opens and after every jump. */
  startAt(progress: number) {
    const left = this.words * (1 - Math.min(Math.max(progress, 0), 1));
    this.needed = Math.max(1, (left / WORDS_PER_MINUTE) * 60 * MIN_SHARE_OF_TIME);
    this.seconds = 0;
  }

  tick(seconds: number) {
    this.seconds += seconds;
  }

  isEarned() {
    return this.seconds >= this.needed;
  }
}
