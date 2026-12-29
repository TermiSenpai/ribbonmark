import type { ReactNode } from "react";
import styles from "./entry-page.module.css";

/** The door of the app: a picture beside what is asked for. On phones the picture goes above. */
export function EntryPage({
  appName,
  logo,
  art,
  title,
  text,
  help,
  choice,
  children,
}: {
  appName: string;
  logo: ReactNode;
  /** Address of a picture. It is only for the eyes. */
  art: string;
  title: string;
  text?: ReactNode;
  /** Under what is asked for. */
  help?: ReactNode;
  /** The last thing of all, like the language. */
  choice?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.entry}>
      <img className={styles.art} src={art} alt="" />
      <main className={styles.panel}>
        <div className={styles.content}>
          <span className={styles.logo} role="img" aria-label={appName}>
            {logo}
          </span>
          <div className={styles.heading}>
            <h1>{title}</h1>
            {text && <p>{text}</p>}
          </div>
          {children}
          {help && <p className={styles.help}>{help}</p>}
          {choice && <div className={styles.choice}>{choice}</div>}
        </div>
      </main>
    </div>
  );
}

/** One thing to do at a time, in the middle of an empty page. */
export function SetupPage({
  steps,
  title,
  text,
  choice,
  children,
}: {
  steps?: ReactNode;
  title: string;
  text?: ReactNode;
  /** The last thing of all, like the language. */
  choice?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className={styles.setup}>
      {steps}
      <div className={styles.heading}>
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
      {children}
      {choice && <div className={styles.choice}>{choice}</div>}
    </main>
  );
}

/** Fields one under another, and what is done with them. */
export function EntryForm({
  id,
  problem,
  onSubmit,
  children,
}: {
  id?: string;
  /** Why it could not be done. It is read aloud when it appears. */
  problem?: string | undefined;
  onSubmit: () => void;
  children: ReactNode;
}) {
  return (
    <form
      id={id}
      className={styles.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {children}
      <p className={styles.problem} role="alert">
        {problem}
      </p>
    </form>
  );
}
