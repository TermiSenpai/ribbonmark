import { ArrowLeft, ChevronFirst, ChevronLast } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { cx } from "../cx.ts";
import { IconButton, iconLink } from "./button.tsx";
import { Range } from "./form-controls.tsx";
import styles from "./reader-bars.module.css";

export function ReaderBar({
  hidden,
  backLink,
  backLabel,
  work,
  chapter,
  toolsLabel,
  tools,
}: {
  hidden: boolean;
  backLink: ReactElement<{ className?: string; children?: ReactNode }>;
  backLabel: string;
  work: string;
  chapter: string;
  toolsLabel: string;
  tools: ReactNode;
}) {
  return (
    <header className={cx(styles.bar, styles.top, hidden && styles.hidden)}>
      {iconLink(backLink, backLabel, <ArrowLeft size="1.25rem" aria-hidden />)}
      <div className={styles.titles}>
        <span>{work}</span>
        <strong>{chapter}</strong>
      </div>
      <div className={styles.tools} role="toolbar" aria-label={toolsLabel}>
        {tools}
      </div>
    </header>
  );
}

/** What stays in view when the bars are hidden. */
export function ReadingLine({ children }: { children: ReactNode }) {
  return (
    <div className={styles.line} aria-hidden>
      {children}
    </div>
  );
}

export function ReaderFooter({
  hidden,
  progress,
  progressText,
  remaining,
  labels,
  shortcuts,
  direction,
  onSeek,
  onPrevious,
  onNext,
}: {
  hidden: boolean;
  /** 0..1 */
  progress: number;
  progressText: string;
  remaining: string;
  labels: { position: string; previous: string; next: string };
  shortcuts: { previous: string; next: string };
  /** Side where the chapter starts. */
  direction?: "ltr" | "rtl" | undefined;
  onSeek: (progress: number) => void;
  onPrevious: (() => void) | undefined;
  onNext: (() => void) | undefined;
}) {
  return (
    <footer className={cx(styles.bar, styles.bottom, hidden && styles.hidden)}>
      <IconButton
        label={labels.previous}
        shortcut={shortcuts.previous}
        disabled={!onPrevious}
        onClick={onPrevious}
      >
        <ChevronFirst size="1.25rem" aria-hidden />
      </IconButton>
      <span className={styles.percent} aria-hidden>
        {progressText}
      </span>
      <Range
        tone="progress"
        direction={direction}
        aria-label={labels.position}
        valueText={progressText}
        value={progress}
        min={0}
        max={1}
        step={0.005}
        onChange={onSeek}
      />
      <span className={styles.remaining}>{remaining}</span>
      <IconButton label={labels.next} shortcut={shortcuts.next} disabled={!onNext} onClick={onNext}>
        <ChevronLast size="1.25rem" aria-hidden />
      </IconButton>
    </footer>
  );
}
