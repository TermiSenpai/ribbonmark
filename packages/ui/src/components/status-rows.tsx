import type { ReactNode } from "react";
import { cx } from "../cx.ts";
import { Badge, type BadgeTone } from "./badge.tsx";
import styles from "./status-rows.module.css";

export type StatusRow = {
  id: string;
  icon: ReactNode;
  tone: Extract<BadgeTone, "neutral" | "info" | "success" | "danger">;
  /** It is happening now. */
  busy?: boolean;
  title: string;
  detail: string;
  aside?: ReactNode;
};

/** Things that are done by themselves, and how each one went. */
export function StatusRows({ rows }: { rows: StatusRow[] }) {
  return (
    <ul className={styles.rows}>
      {rows.map(({ id, icon, tone, busy, title, detail, aside }) => (
        <li key={id}>
          <span className={cx(styles.icon, busy && styles.busy)} data-tone={tone}>
            {icon}
          </span>
          <span className={styles.text}>
            <strong>{title}</strong>
            <span>{detail}</span>
          </span>
          {aside}
        </li>
      ))}
    </ul>
  );
}

export type EventRow = {
  id: string;
  /** The hour, and the whole date for machines and on pointing at it. */
  time: { short: string; whole: string; value: string };
  level: { label: string; tone: BadgeTone };
  text: string;
};

/** What has happened, one thing per line. */
export function EventRows({ rows }: { rows: EventRow[] }) {
  return (
    <ol className={styles.events}>
      {rows.map(({ id, time, level, text }) => (
        <li key={id}>
          <time dateTime={time.value} title={time.whole}>
            {time.short}
          </time>
          <span>
            <Badge tone={level.tone}>{level.label}</Badge>
          </span>
          <span className={styles.event}>{text}</span>
        </li>
      ))}
    </ol>
  );
}
