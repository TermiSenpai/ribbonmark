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
  /** Not the first one in view: its cover can wait, and the title is not the one of the page. */
  secondary?: boolean;
};

export function FeaturedWork({ title, synopsis, meta, cover, actions, secondary }: FeaturedWorkProps) {
  const Title = secondary ? "h2" : "h1";
  return (
    <article className={styles.card}>
      <div className={styles.copy}>
        <Title className={styles.title}>{title}</Title>
        {synopsis && <p className={styles.synopsis}>{synopsis}</p>}
        <p className={styles.meta}>{meta}</p>
        <div className={styles.actions}>{actions}</div>
      </div>
      <div className={styles.art}>
        <Cover {...cover} sizes="(width < 45rem) 100vw, 25rem" eager={!secondary} />
      </div>
    </article>
  );
}
