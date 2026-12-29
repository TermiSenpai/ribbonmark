import type { ReactNode } from "react";
import { cx } from "../cx.ts";
import styles from "./notice.module.css";

/** An empty place or something that could not be opened: what happens and what to do. */
export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className={styles.empty}>
      <span className={styles.icon}>{icon}</span>
      <h1>{title}</h1>
      <p>{text}</p>
      {action}
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warning"; children: ReactNode }) {
  return <div className={cx(styles.notice, tone === "warning" && styles.warning)}>{children}</div>;
}

/** Something about the whole app, above the page while it lasts. */
export function Banner({
  icon,
  children,
  action,
}: {
  icon: ReactNode;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={styles.banner}>
      {icon}
      <p>{children}</p>
      {action}
    </div>
  );
}

/** Floating message above the lower bar. Stays until the reader answers it. */
export function Toast({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className={styles.toast} role="status">
      <span>{children}</span>
      {action}
    </div>
  );
}
