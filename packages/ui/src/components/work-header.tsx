import type { ReactNode } from "react";
import { Cover, type CoverProps } from "./cover.tsx";
import styles from "./work-header.module.css";

export type WorkHeaderProps = {
  title: string;
  byline?: string | undefined;
  meta: string;
  synopsis: string;
  cover: CoverProps;
  warnings?: { label: string; items: string[] } | undefined;
  actions: ReactNode;
};

/** What a reader wants to know before the first line. */
export function WorkHeader({ title, byline, meta, synopsis, cover, warnings, actions }: WorkHeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.cover}>
        <Cover {...cover} eager />
      </div>
      <div className={styles.text}>
        <h1>{title}</h1>
        {byline && <p>{byline}</p>}
        <p className={styles.meta}>{meta}</p>
        {synopsis && <p className={styles.synopsis}>{synopsis}</p>}
        {warnings && warnings.items.length > 0 && (
          <div>
            <h2 className={styles.label}>{warnings.label}</h2>
            <ul className={styles.warnings}>
              {warnings.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}
        <div className={styles.actions}>{actions}</div>
      </div>
    </header>
  );
}
