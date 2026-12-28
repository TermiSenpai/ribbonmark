import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "../cx.ts";
import styles from "./activity.module.css";
import { ProgressBar } from "./progress-bar.tsx";

/** A few numbers that say it all by themselves. */
export function Stats({ items }: { items: { id: string; value: string; label: string }[] }) {
  return (
    <dl className={styles.stats}>
      {items.map(({ id, value, label }) => (
        <div key={id}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export type ChartBar = {
  id: string;
  /** Under the bar. */
  label: string;
  /** 0..1 of the tallest one. */
  size: number;
  /** Above the bar when there is room, and always when it is pointed at. */
  value: string;
  /** The day and its value, said whole. */
  description: string;
  isNow?: boolean;
};

/** Bars of one measure along the days. It is also a list, that says every value. */
export function BarChart({ label, bars }: { label: string; bars: ChartBar[] }) {
  return (
    <div className={styles.chart}>
      <ol className={styles.bars} aria-label={label} data-dense={bars.length > 14 || undefined}>
        {bars.map((bar) => (
          <li key={bar.id} className={cx(bar.isNow && styles.now)} title={bar.description}>
            <span className={styles.said}>{bar.description}</span>
            <span className={styles.column} aria-hidden>
              {bar.size > 0 && <span className={styles.value}>{bar.value}</span>}
              <span
                className={cx(styles.bar, bar.size === 0 && styles.none)}
                style={{ blockSize: `${bar.size * 100}%` }}
              />
            </span>
            <span className={styles.day} aria-hidden>
              {bar.label}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** How something is shared out, each part with its bar. */
export function ShareList({
  items,
}: {
  items: { id: string; label: string; value: string; share: number }[];
}) {
  return (
    <ul className={styles.shares}>
      {items.map(({ id, label, value, share }) => (
        <li key={id}>
          <span className={styles.line}>
            <strong>{label}</strong>
            <span>{value}</span>
          </span>
          <ProgressBar value={share} label={label} />
        </li>
      ))}
    </ul>
  );
}

/** What was meant to be read today, for whoever wants to be told. */
export function GoalCard({
  title,
  aside,
  progress,
  days,
}: {
  title: string;
  aside?: ReactNode;
  progress?: { value: number; label: string } | undefined;
  days: { id: string; label: string; description: string; isDone: boolean; isToday: boolean }[];
}) {
  return (
    <section className={styles.goal}>
      <header className={styles.line}>
        <h2>{title}</h2>
        {aside && <span>{aside}</span>}
      </header>
      {progress && <ProgressBar value={progress.value} label={progress.label} />}
      <ol className={styles.week}>
        {days.map((day) => (
          <li key={day.id} className={cx(day.isDone && styles.reached, day.isToday && styles.now)}>
            <span className={styles.said}>{day.description}</span>
            <span className={styles.mark} aria-hidden>
              {day.isDone && <Check size="1rem" />}
            </span>
            <span aria-hidden>{day.label}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
