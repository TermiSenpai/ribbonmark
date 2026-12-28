import { RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { IconButton } from "./button.tsx";
import styles from "./chapter-end.module.css";
import { Cover, type CoverProps } from "./cover.tsx";

export type ChapterEndProps = {
  title: string;
  text: string;
  againLabel: string;
  onAgain: () => void;
  next?: { meta: string; title: string; cover: CoverProps; action: ReactNode } | undefined;
  /** Something to do before leaving, such as saying what it was like. */
  children?: ReactNode;
  /** Quieter ways out, under the card. */
  links: ReactNode;
};

/** What appears after the last line: how far you are and what comes next. No countdown. */
export function ChapterEnd({ title, text, againLabel, onAgain, next, links, children }: ChapterEndProps) {
  return (
    <section className={styles.end}>
      <div className={styles.summary}>
        <div>
          <h2>{title}</h2>
          <p>{text}</p>
        </div>
        <IconButton label={againLabel} onClick={onAgain}>
          <RotateCcw size="1.25rem" aria-hidden />
        </IconButton>
      </div>
      {children && <div className={styles.card}>{children}</div>}
      {next && (
        <div className={styles.next}>
          <span className={styles.art}>
            <Cover {...next.cover} />
          </span>
          <div className={styles.text}>
            <span>{next.meta}</span>
            <h3>{next.title}</h3>
          </div>
          {next.action}
        </div>
      )}
      <div className={styles.links}>{links}</div>
    </section>
  );
}
