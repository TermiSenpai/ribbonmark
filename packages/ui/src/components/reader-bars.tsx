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
      {iconLink(backLink, backLabel, <ArrowLeft size={20} aria-hidden />)}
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

export function ReaderFooter({
  hidden,
  besidePanel = false,
  progress,
  progressText,
  remaining,
  labels,
  onSeek,
  onPrevious,
  onNext,
}: {
  hidden: boolean;
  /** Leaves room for an open `SidePanel` on wide screens. */
  besidePanel?: boolean;
  /** 0..1 */
  progress: number;
  progressText: string;
  remaining: string;
  labels: { position: string; previous: string; next: string };
  onSeek: (progress: number) => void;
  onPrevious: (() => void) | undefined;
  onNext: (() => void) | undefined;
}) {
  return (
    <footer
      className={cx(styles.bar, styles.bottom, besidePanel && styles.besidePanel, hidden && styles.hidden)}
    >
      <IconButton label={labels.previous} shortcut="[" disabled={!onPrevious} onClick={onPrevious}>
        <ChevronFirst size={20} aria-hidden />
      </IconButton>
      <span className={styles.percent} aria-hidden>
        {progressText}
      </span>
      <Range
        tone="progress"
        aria-label={labels.position}
        valueText={progressText}
        value={progress}
        min={0}
        max={1}
        step={0.005}
        onChange={onSeek}
      />
      <span className={styles.remaining}>{remaining}</span>
      <IconButton label={labels.next} shortcut="]" disabled={!onNext} onClick={onNext}>
        <ChevronLast size={20} aria-hidden />
      </IconButton>
    </footer>
  );
}
