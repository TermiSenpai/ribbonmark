import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import type { LinkElement } from "../link.ts";
import { iconLink } from "./button.tsx";
import styles from "./writing-bar.module.css";

/** Always in view while a chapter is written: which one it is, how it is saved and what to do with it. */
export function WritingBar({
  backLink,
  backLabel,
  work,
  chapter,
  status,
  tools,
  children,
}: {
  backLink: LinkElement;
  backLabel: string;
  work: string;
  chapter: string;
  /** How the text is saved. On phones it takes the place of the title of the work. */
  status?: ReactNode;
  tools: ReactNode;
  /** In the middle of the bar. */
  children?: ReactNode;
}) {
  return (
    <header className={styles.bar}>
      {iconLink(backLink, backLabel, <ArrowLeft size="1.25rem" aria-hidden />)}
      <div className={styles.titles} data-status={status ? true : undefined}>
        <span className={styles.work}>{work}</span>
        <h1>{chapter}</h1>
        {status && <span className={styles.status}>{status}</span>}
      </div>
      {children && <div className={styles.middle}>{children}</div>}
      <div className={styles.tools}>{tools}</div>
    </header>
  );
}
