import { cloneElement, type ReactNode, useId } from "react";
import { cx } from "../cx.ts";
import type { LinkElement } from "../link.ts";
import { useRoving } from "../use-roving.ts";
import styles from "./tabs.module.css";

/** Several views in the same place. */
export function Tabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  children,
}: {
  label: string;
  tabs: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  children: ReactNode;
}) {
  const base = useId();
  const roving = useRoving<HTMLDivElement>();
  return (
    <div className={styles.tabs}>
      <div role="tablist" aria-label={label} className={styles.row} {...roving}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${base}-${tab.id}`}
            aria-selected={tab.id === value}
            className={styles.tab}
            onClick={() => onChange(tab.id)}
            onFocus={() => tab.id !== value && onChange(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-labelledby={`${base}-${value}`}>
        {children}
      </div>
    </div>
  );
}

/** Pages of the same section. They look like tabs and are links, because each one has its address. */
export function TabLinks({
  label,
  links,
  variant = "tabs",
}: {
  label: string;
  /** Pills choose what is shown of one page. */
  variant?: "tabs" | "pills";
  links: {
    id: string;
    label: string;
    active: boolean;
    link: LinkElement;
  }[];
}) {
  return (
    <nav aria-label={label} className={cx(variant === "pills" ? styles.pills : styles.row, styles.links)}>
      {links.map(({ id, link, label: text, active }) =>
        cloneElement(link, {
          key: id,
          className: variant === "pills" ? styles.pill! : styles.tab!,
          "aria-current": active ? "page" : undefined,
          children: text,
        }),
      )}
    </nav>
  );
}
