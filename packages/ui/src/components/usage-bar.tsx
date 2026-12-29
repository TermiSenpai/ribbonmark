import styles from "./usage-bar.module.css";

export type UsagePart = {
  id: string;
  label: string;
  /** Of the whole bar, from 0 to 1. */
  share: number;
  tone: "accent" | "progress" | "success";
};

/** How much room is taken, by what, and how much is left. */
export function UsageBar({ title, aside, parts }: { title: string; aside?: string; parts: UsagePart[] }) {
  return (
    <section className={styles.usage}>
      <header>
        <strong>{title}</strong>
        {aside && <span>{aside}</span>}
      </header>
      {/* The words below say the same. */}
      <div className={styles.track} aria-hidden>
        {parts.map(({ id, share, tone }) => (
          <span key={id} data-tone={tone} style={{ inlineSize: `${share * 100}%` }} />
        ))}
      </div>
      <ul>
        {parts.map(({ id, label, tone }) => (
          <li key={id}>
            <span className={styles.dot} data-tone={tone} aria-hidden />
            {label}
          </li>
        ))}
      </ul>
    </section>
  );
}
