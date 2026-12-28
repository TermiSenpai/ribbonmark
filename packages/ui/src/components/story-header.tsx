import { Badge, Counts } from "./badge.tsx";
import { Cover } from "./cover.tsx";
import { ProgressBar } from "./progress-bar.tsx";
import styles from "./story-header.module.css";
import type { WorkHeaderProps } from "./work-header.tsx";

/** A work of a single chapter: its first lines say more than a list with one item. */
export function StoryHeader({
  title,
  byline,
  synopsis,
  excerpt,
  language,
  cover,
  badges = [],
  progress,
  counts = [],
  warnings,
  actions,
}: Omit<WorkHeaderProps, "meta"> & { excerpt?: string | undefined; language?: string }) {
  return (
    <header className={styles.header}>
      <div className={styles.cover}>
        <Cover {...cover} sizes="(width < 45rem) 60vw, 21rem" eager />
      </div>
      <div className={styles.text}>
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
        {byline && <p className={styles.byline}>{byline}</p>}
        {synopsis && <p className={styles.synopsis}>{synopsis}</p>}
        {excerpt && (
          <p className={styles.excerpt} lang={language}>
            {excerpt}
          </p>
        )}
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
        <div className={styles.foot}>
          <Counts items={counts} />
          {progress && (
            <div className={styles.progress}>
              <ProgressBar value={progress.value} label={progress.label} />
              <p>{progress.text}</p>
            </div>
          )}
          <div className={styles.actions}>{actions}</div>
        </div>
      </div>
    </header>
  );
}
