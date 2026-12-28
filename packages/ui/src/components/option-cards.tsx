import { cloneElement, type ReactNode } from "react";
import type { LinkElement } from "../link.ts";
import styles from "./option-cards.module.css";

export type OptionCard = {
  id: string;
  icon: ReactNode;
  title: string;
  text: string;
  /** One of several to choose from, with the chosen one marked. */
  selected?: boolean;
} & ({ link: LinkElement; onSelect?: never } | { onSelect: () => void; link?: never });

/** The few ways there are to begin or to do something, each one with what it is for. */
export function OptionCards({ items, label }: { items: OptionCard[]; label?: string }) {
  return (
    <ul className={styles.cards} aria-label={label}>
      {items.map(({ id, icon, title, text, selected, link, onSelect }) => {
        const children = (
          <>
            {icon}
            <strong>{title}</strong>
            <span>{text}</span>
          </>
        );
        return (
          <li key={id}>
            {link ? (
              cloneElement(link, { className: styles.card, children })
            ) : (
              <button type="button" className={styles.card} aria-pressed={selected} onClick={onSelect}>
                {children}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
