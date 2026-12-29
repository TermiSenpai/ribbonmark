import { cloneElement, type ReactNode } from "react";
import { cx } from "../cx.ts";
import type { LinkElement } from "../link.ts";
import styles from "./settings.module.css";

export type SettingsLink = {
  id: string;
  label: string;
  icon: ReactNode;
  link: LinkElement;
  active: boolean;
};

/** Settings by groups: their names at one side and the ones of the open group at the other. */
export function SettingsLayout({
  label,
  links,
  wide = false,
  children,
}: {
  label: string;
  links: SettingsLink[];
  /** For lists and tables, that can use all the room. */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={styles.layout}>
      <nav className={styles.groups} aria-label={label}>
        <ul>
          {links.map((item) => (
            <li key={item.id}>
              {cloneElement(item.link, {
                className: cx(styles.group, item.active && styles.active),
                "aria-current": item.active ? "page" : undefined,
                children: (
                  <>
                    {item.icon}
                    {item.label}
                  </>
                ),
              })}
            </li>
          ))}
        </ul>
      </nav>
      <div className={cx(styles.settings, wide && styles.wide)}>{children}</div>
    </div>
  );
}

/** One setting: what it is, what it does and the control that changes it. The control says its own name. */
export function SettingRow({
  label,
  text,
  problem,
  below = false,
  children,
}: {
  label: string;
  text?: ReactNode;
  /** Why the last change was not taken. */
  problem?: string | undefined;
  /** The control needs the whole width. */
  below?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cx(styles.row, below && styles.below)}>
      <div className={styles.text}>
        <strong>{label}</strong>
        {text && <p>{text}</p>}
        <p role="status" className={styles.problem}>
          {problem}
        </p>
      </div>
      <div className={styles.control}>{children}</div>
    </div>
  );
}
