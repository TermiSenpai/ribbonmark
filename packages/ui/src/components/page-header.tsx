import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "../cx.ts";
import type { LinkElement } from "../link.ts";
import { iconLink } from "./button.tsx";
import styles from "./page-header.module.css";

/** Where to go from a page that is inside another one. Wide screens have the side menu for that. */
export type Back = { label: string; link: LinkElement };

/** Title of a section of the app, what is in it and what can be done there. */
export function PageHeader({
  title,
  text,
  actions,
  back,
  hasMainAction = false,
}: {
  title: string;
  text?: ReactNode;
  actions?: ReactNode;
  back?: Back;
  /** Its action is what the page is for: on phones it takes a row of its own. */
  hasMainAction?: boolean;
}) {
  return (
    <header className={styles.header}>
      {back && (
        <span className={styles.back}>{iconLink(back.link, back.label, <ArrowLeft aria-hidden />)}</span>
      )}
      <div className={styles.text}>
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
      {actions && <div className={cx(styles.actions, hasMainAction && styles.main)}>{actions}</div>}
    </header>
  );
}

/** Above a page without a title at the top, on phones. */
export function PhoneBar({ back, children }: { back: Back; children?: ReactNode }) {
  return (
    <div className={styles.bar}>
      {iconLink(back.link, back.label, <ArrowLeft aria-hidden />)}
      <span>{children}</span>
    </div>
  );
}
