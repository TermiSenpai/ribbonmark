import { ArrowDownToLine, Circle, CircleCheck, CircleDot, LoaderCircle } from "lucide-react";
import { cloneElement, type ReactNode } from "react";
import { cx } from "../cx.ts";
import type { LinkElement } from "../link.ts";
import { Badge } from "./badge.tsx";
import styles from "./chapter-rows.module.css";

export type ChapterRow = {
  id: string;
  number: string;
  title: string;
  /** Who tells it. */
  detail?: string | undefined;
  media: string;
  time: string;
  status: "unread" | "current" | "read";
  statusLabel: string;
  newLabel?: string | undefined;
  link: LinkElement;
  /** It can be read without connection, or it will be in a moment. */
  kept?: { isReady: boolean; label: string } | undefined;
  /** What is done with it most, where there is room. */
  action?: ReactNode;
  /** What can be done with it. */
  menu?: ReactNode;
};

const icons = { unread: Circle, current: CircleDot, read: CircleCheck };

/** Chapters of a work, with what there is in each one. */
export function ChapterRows({ rows }: { rows: ChapterRow[] }) {
  return (
    <ol className={styles.rows}>
      {rows.map((row) => {
        const Icon = icons[row.status];
        return (
          <li key={row.id} id={`chapter-${row.id}`} className={cx(styles.row, styles[row.status])}>
            <Icon className={styles.status} size="1.25rem" role="img" aria-label={row.statusLabel} />
            <span className={styles.number}>{row.number}</span>
            <span className={styles.title}>
              {cloneElement(row.link, { className: styles.link, children: row.title })}
              {row.detail && <span className={styles.meta}>{row.detail}</span>}
            </span>
            {row.newLabel && <Badge tone="accent">{row.newLabel}</Badge>}
            <span className={cx(styles.meta, styles.media)}>{row.media}</span>
            <span className={cx(styles.meta, styles.time)}>{row.time}</span>
            {row.kept ? (
              <Kept {...row.kept} />
            ) : (
              row.action && <span className={cx(styles.menu, styles.action)}>{row.action}</span>
            )}
            {row.menu && <span className={styles.menu}>{row.menu}</span>}
          </li>
        );
      })}
    </ol>
  );
}

function Kept({ isReady, label }: { isReady: boolean; label: string }) {
  const Icon = isReady ? ArrowDownToLine : LoaderCircle;
  return (
    <span className={cx(styles.kept, isReady && styles.ready)} title={label}>
      <Icon size="1.125rem" role="img" aria-label={label} />
    </span>
  );
}
