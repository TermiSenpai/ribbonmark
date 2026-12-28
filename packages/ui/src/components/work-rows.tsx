import { ChevronRight } from "lucide-react";
import { cloneElement, type ReactNode, type Ref, useRef } from "react";
import { cx } from "../cx.ts";
import type { LinkElement } from "../link.ts";
import { useColumns } from "../use-columns.ts";
import { type CountItem, Counts } from "./badge.tsx";
import { Cover, type CoverProps } from "./cover.tsx";
import { ProgressBar } from "./progress-bar.tsx";
import styles from "./work-rows.module.css";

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

/** Leads from a section to everything in it. */
export function MoreLink({ link, children }: { link: LinkElement; children: ReactNode }) {
  return cloneElement(link, {
    className: styles.more,
    children: (
      <>
        {children}
        <ChevronRight size="1.125rem" aria-hidden />
      </>
    ),
  });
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
                  <Cover {...item.cover} sizes="4rem" />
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
  chapters: { id: string; label: string; shortLabel: string; age: string; link: LinkElement }[];
  /** They are not news any more. */
  isSeen?: boolean;
};

const LEAST_UPDATES = 6;

/** Works with new chapters: the newest in red, the one before in grey. With `rows`, only the ones that fit in them. */
export function UpdateGrid({ items, rows }: { items: UpdateItem[]; rows?: number }) {
  const list = useRef<HTMLUListElement>(null);
  const columns = useColumns(list);
  const shown = rows && columns ? Math.max(LEAST_UPDATES, columns * rows) : items.length;
  return (
    <ul ref={list} className={styles.grid}>
      {items.slice(0, shown).map((item) => (
        <li key={item.id} className={styles.update}>
          <span className={styles.art}>
            <Cover {...item.cover} sizes="(width < 45rem) 50vw, 7rem" />
          </span>
          <div className={styles.body}>
            <h3>{cloneElement(item.link, { children: item.title })}</h3>
            <p className={styles.meta}>{item.kind}</p>
            <ul className={styles.chapters}>
              {item.chapters.map((chapter, index) => (
                <li key={chapter.id}>
                  {cloneElement(chapter.link, {
                    className: cx(styles.chapter, index === 0 && !item.isSeen && styles.newest),
                    children: (
                      <>
                        <span className={styles.long}>{chapter.label}</span>
                        <span className={styles.short}>{chapter.shortLabel}</span>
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

export type WorkItem = {
  id: string;
  title: string;
  meta: string;
  cover: CoverProps;
  link: LinkElement;
  progress?: { value: number; label: string } | undefined;
  /** Under one cover there is more than one work. */
  stacked?: boolean;
};

export function WorkGrid({
  items,
  size = "md",
  oneRow = false,
  ref,
}: {
  items: WorkItem[];
  size?: "md" | "lg";
  /** Only the ones that fit side by side. On phones, a row that slides. */
  oneRow?: boolean;
  ref?: Ref<HTMLUListElement>;
}) {
  const row = useRef<HTMLUListElement>(null);
  const columns = useColumns(row);
  const shown = oneRow ? items.slice(0, columns ?? items.length) : items;
  return (
    <ul
      ref={oneRow ? row : ref}
      className={cx(styles.works, size === "lg" && styles.large, oneRow && styles.oneRow)}
    >
      {shown.map((item) => (
        <li key={item.id}>
          {cloneElement(item.link, {
            className: styles.work,
            children: (
              <>
                <span className={cx(styles.poster, item.stacked && styles.stacked)}>
                  <Cover {...item.cover} sizes="(width < 45rem) 50vw, 12rem" />
                </span>
                <strong>{item.title}</strong>
                <span className={styles.meta}>{item.meta}</span>
                {item.progress && <ProgressBar value={item.progress.value} label={item.progress.label} />}
              </>
            ),
          })}
        </li>
      ))}
    </ul>
  );
}

/** The shape of a grid while its works arrive. */
export function WorkGridPlaceholder({ label, count = 12 }: { label: string; count?: number }) {
  return (
    <div className={styles.works} role="status" aria-label={label}>
      {Array.from({ length: count }, (_, index) => (
        <span key={index} className={styles.placeholder} aria-hidden>
          <span className={styles.poster} />
          <span />
          <span />
        </span>
      ))}
    </div>
  );
}

export type WorkRowItem = Omit<WorkItem, "link"> & {
  /** Something in the trash leads nowhere. */
  link?: LinkElement;
  /** At the end of the row: how long it is, a badge or what can be done with it. */
  aside?: ReactNode;
  /** How it stands, before what is at the end. On a phone there is no room: `short` takes the place of `meta`. */
  note?: { content: ReactNode; short: string };
};

/** Works one under another. Only its title is the link, so the row can hold other controls. */
export function WorkRows({ items, ref }: { items: WorkRowItem[]; ref?: Ref<HTMLUListElement> }) {
  return (
    <ul ref={ref} className={styles.rows}>
      {items.map((item) => (
        <li key={item.id}>
          <WorkRow {...item} />
        </li>
      ))}
    </ul>
  );
}

export function WorkRow({
  title,
  meta,
  cover,
  link,
  progress,
  aside,
  note,
}: Omit<WorkRowItem, "id" | "stacked">) {
  return (
    <div className={cx(styles.row, styles.wide)}>
      <span className={styles.thumb}>
        <Cover {...cover} sizes="4rem" />
      </span>
      <span className={styles.text}>
        {link ? (
          cloneElement(link, { className: styles.cover, children: <strong>{title}</strong> })
        ) : (
          <strong>{title}</strong>
        )}
        <span className={cx(styles.meta, note && styles.long)}>{meta}</span>
        {note && <span className={cx(styles.meta, styles.short)}>{note.short}</span>}
        {progress && (
          <span className={styles.bar}>
            <ProgressBar value={progress.value} label={progress.label} />
          </span>
        )}
      </span>
      {(aside || note) && (
        <span className={styles.aside}>
          {note && <span className={styles.long}>{note.content}</span>}
          {aside}
        </span>
      )}
    </div>
  );
}

export type StoryItem = {
  id: string;
  title: string;
  meta: string;
  /** Its first lines. The first story shows them instead of its data. */
  excerpt?: string | undefined;
  /** Language of those lines. */
  language?: string;
  counts: CountItem[];
  cover: CoverProps;
  link: LinkElement;
};

/** Works to come into through what they have: the first one with its first lines. */
export function StoryCards({ items }: { items: StoryItem[] }) {
  return (
    <ul className={styles.stories}>
      {items.map((item) => (
        <li key={item.id} className={cx(styles.story, item.excerpt && styles.lead)}>
          <span className={styles.art}>
            <Cover {...item.cover} sizes="14rem" />
          </span>
          <div className={styles.storyText}>
            <h3>{cloneElement(item.link, { className: styles.cover, children: item.title })}</h3>
            {item.excerpt ? (
              <p className={styles.excerpt} lang={item.language}>
                {item.excerpt}
              </p>
            ) : (
              <p className={styles.meta}>{item.meta}</p>
            )}
            <div className={styles.counts}>
              <Counts items={item.counts} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
