import { ChevronRight } from "lucide-react";
import { cloneElement, type ReactNode } from "react";
import type { LinkElement } from "../link.ts";
import styles from "./data-list.module.css";

/** Names and values, one pair per line. */
export function DataList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className={styles.data}>
      {items.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export type ListRow = {
  id: string;
  icon: ReactNode;
  title: string;
  detail?: string | undefined;
  aside?: ReactNode;
  /** A control before everything else, such as a tick. */
  lead?: ReactNode;
  link?: LinkElement;
  onSelect?: () => void;
  /** One of several to look at, with the one in view marked. */
  current?: boolean;
};

/** Lines with an icon. The ones that lead somewhere end in an arrow. */
export function ListRows({ rows }: { rows: ListRow[] }) {
  return (
    <ul className={styles.rows}>
      {rows.map(({ id, icon, title, detail, aside, lead, link, onSelect, current }) => (
        <li
          key={id}
          className={link || onSelect ? styles.linked : undefined}
          data-choice={current !== undefined || undefined}
        >
          {lead}
          <span className={styles.icon}>{icon}</span>
          <span className={styles.text}>
            {link ? (
              cloneElement(link, { className: styles.link, children: title })
            ) : onSelect ? (
              <button
                type="button"
                className={styles.link}
                aria-current={current || undefined}
                onClick={onSelect}
              >
                {title}
              </button>
            ) : (
              <strong>{title}</strong>
            )}
            {detail && <span>{detail}</span>}
          </span>
          {aside && <span className={styles.aside}>{aside}</span>}
          {(link || onSelect) && current === undefined && <ChevronRight size="1.25rem" aria-hidden />}
        </li>
      ))}
    </ul>
  );
}

export type NavGroupItem = {
  id: string;
  label: string;
  icon: ReactNode;
  aside?: string | undefined;
} & ({ link: LinkElement; onSelect?: never } | { onSelect: () => void; link?: never });

/** Destinations that do not fit in the bar of a phone. */
export function NavGroup({ items }: { items: NavGroupItem[] }) {
  return (
    <ul className={styles.nav}>
      {items.map((item) => {
        const children = (
          <>
            {item.icon}
            <span>{item.label}</span>
            {item.aside && <span className={styles.aside}>{item.aside}</span>}
          </>
        );
        return (
          <li key={item.id}>
            {item.link ? (
              cloneElement(item.link, { className: styles.entry, children })
            ) : (
              <button type="button" className={styles.entry} onClick={item.onSelect}>
                {children}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
