import { cloneElement, type ReactElement, type ReactNode, useId } from "react";
import { cx } from "../cx.ts";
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
}: {
  label: string;
  links: {
    id: string;
    label: string;
    active: boolean;
    link: ReactElement<{ className?: string; children?: ReactNode; "aria-current"?: "page" | undefined }>;
  }[];
}) {
  return (
    <nav aria-label={label} className={cx(styles.row, styles.links)}>
      {links.map(({ id, link, label: text, active }) =>
        cloneElement(link, {
          key: id,
          className: styles.tab!,
          "aria-current": active ? "page" : undefined,
          children: text,
        }),
      )}
    </nav>
  );
}
