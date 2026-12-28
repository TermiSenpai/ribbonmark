import type { ReactNode } from "react";
import styles from "./page-header.module.css";

/** Title of a section of the app, what is in it and what can be done there. */
export function PageHeader({
  title,
  text,
  actions,
}: {
  title: string;
  text?: string | undefined;
  actions?: ReactNode;
}) {
  return (
    <header className={styles.header}>
      <div className={styles.text}>
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}
