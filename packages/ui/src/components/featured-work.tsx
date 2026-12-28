import type { ReactNode } from "react";
import { Cover, type CoverProps } from "./cover.tsx";
import styles from "./featured-work.module.css";

export type FeaturedWorkProps = {
  title: string;
  synopsis?: string | undefined;
  meta: string;
  cover: CoverProps;
  /** Main button and, if there is one, a second action. */
  actions: ReactNode;
};

export function FeaturedWork({ title, synopsis, meta, cover, actions }: FeaturedWorkProps) {
  return (
    <article className={styles.card}>
      <div className={styles.copy}>
        <h1 className={styles.title}>{title}</h1>
        {synopsis && <p className={styles.synopsis}>{synopsis}</p>}
        <p className={styles.meta}>{meta}</p>
        <div className={styles.actions}>{actions}</div>
      </div>
      <div className={styles.art}>
        <Cover {...cover} eager />
      </div>
    </article>
  );
}
