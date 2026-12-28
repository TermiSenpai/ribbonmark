import type { ReactNode } from "react";
import { Badge, type BadgeTone, type CountItem, Counts } from "./badge.tsx";
import { Cover, type CoverProps } from "./cover.tsx";
import { ProgressBar } from "./progress-bar.tsx";
import styles from "./work-header.module.css";

export type WorkHeaderProps = {
  title: string;
  byline?: string | undefined;
  meta: string;
  synopsis: string;
  cover: CoverProps;
  badges?: { label: string; tone?: BadgeTone }[];
  progress?: { value: number; label: string; text: string } | undefined;
  /** What it has besides text. On wide screens the page has room for it elsewhere. */
  counts?: CountItem[];
  warnings?: { label: string; items: string[] } | undefined;
  actions: ReactNode;
};

/** What a reader wants to know before the first line. */
export function WorkHeader(props: WorkHeaderProps) {
  const {
    title,
    byline,
    meta,
    synopsis,
    cover,
    badges = [],
    progress,
    counts = [],
    warnings,
    actions,
  } = props;
  return (
    <header className={styles.header}>
      {cover.src && (
        <div className={styles.backdrop} aria-hidden>
          <img src={cover.src} srcSet={cover.srcSet} sizes="20rem" alt="" />
        </div>
      )}
      <div className={styles.cover}>
        <Cover {...cover} sizes="(width < 45rem) 8rem, 14.5rem" eager />
      </div>
      <div className={styles.text}>
        <div className={styles.names}>
          {badges.length > 0 && (
            <ul className={styles.badges}>
              {badges.map(({ label, tone }) => (
                <li key={label}>
                  <Badge {...(tone && { tone })}>{label}</Badge>
                </li>
              ))}
            </ul>
          )}
          <h1>{title}</h1>
          {byline && <p>{byline}</p>}
          <p className={styles.meta}>{meta}</p>
        </div>
        {(synopsis || (warnings && warnings.items.length > 0)) && (
          <div className={styles.about}>
            {synopsis && <p className={styles.synopsis}>{synopsis}</p>}
            {warnings && warnings.items.length > 0 && (
              <div>
                <h2 className={styles.label}>{warnings.label}</h2>
                <ul className={styles.badges}>
                  {warnings.items.map((item) => (
                    <li key={item}>
                      <Badge>{item}</Badge>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
        {progress && (
          <div className={styles.progress}>
            <ProgressBar value={progress.value} label={progress.label} />
            <p className={styles.meta}>{progress.text}</p>
          </div>
        )}
        <div className={styles.actions}>{actions}</div>
        {counts.length > 0 && (
          <div className={styles.counts}>
            <Counts items={counts} />
          </div>
        )}
      </div>
    </header>
  );
}
