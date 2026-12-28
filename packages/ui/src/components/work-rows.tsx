import { cloneElement, type ReactElement, type ReactNode } from "react";
import { cx } from "../cx.ts";
import { Cover, type CoverProps } from "./cover.tsx";
import { ProgressBar } from "./progress-bar.tsx";
import styles from "./work-rows.module.css";

type LinkElement = ReactElement<{ className?: string; children?: ReactNode }>;

export function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={styles.panel}>
      <header className={styles.head}>
        <h2>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

export type ContinueItem = {
  id: string;
  title: string;
  meta: string;
  progress: number;
  progressLabel: string;
  cover: CoverProps;
  link: LinkElement;
};

export function ContinueList({ items }: { items: ContinueItem[] }) {
  return (
    <ul className={styles.continue}>
      {items.map((item) => (
        <li key={item.id}>
          {cloneElement(item.link, {
            className: styles.row!,
            children: (
              <>
                <span className={styles.thumb}>
                  <Cover {...item.cover} />
                </span>
                <span className={styles.text}>
                  <strong>{item.title}</strong>
                  <span className={styles.meta}>{item.meta}</span>
                  <ProgressBar value={item.progress} label={item.progressLabel} />
                </span>
              </>
            ),
          })}
        </li>
      ))}
    </ul>
  );
}

export type UpdateItem = {
  id: string;
  title: string;
  kind: string;
  cover: CoverProps;
  link: LinkElement;
  chapters: { id: string; label: string; age: string; link: LinkElement }[];
};

/** Works with new chapters: the newest in red, the one before in grey. */
export function UpdateGrid({ items }: { items: UpdateItem[] }) {
  return (
    <ul className={styles.grid}>
      {items.map((item) => (
        <li key={item.id} className={styles.update}>
          <span className={styles.art}>
            <Cover {...item.cover} />
          </span>
          <div className={styles.body}>
            <h3>{cloneElement(item.link, { children: item.title })}</h3>
            <p className={styles.meta}>{item.kind}</p>
            <ul className={styles.chapters}>
              {item.chapters.map((chapter, index) => (
                <li key={chapter.id}>
                  {cloneElement(chapter.link, {
                    className: cx(styles.chapter, index === 0 && styles.newest),
                    children: (
                      <>
                        <span>{chapter.label}</span>
                        <span className={styles.age}>{chapter.age}</span>
                      </>
                    ),
                  })}
                </li>
              ))}
            </ul>
          </div>
        </li>
      ))}
    </ul>
  );
}

export type WorkItem = { id: string; title: string; meta: string; cover: CoverProps; link: LinkElement };

export function WorkGrid({ items }: { items: WorkItem[] }) {
  return (
    <ul className={styles.works}>
      {items.map((item) => (
        <li key={item.id}>
          {cloneElement(item.link, {
            className: styles.work!,
            children: (
              <>
                <span className={styles.poster}>
                  <Cover {...item.cover} />
                </span>
                <strong>{item.title}</strong>
                <span className={styles.meta}>{item.meta}</span>
              </>
            ),
          })}
        </li>
      ))}
    </ul>
  );
}
