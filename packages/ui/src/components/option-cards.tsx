import { cloneElement, type ReactNode } from "react";
import type { LinkElement } from "../link.ts";
import styles from "./option-cards.module.css";

export type OptionCard = {
  id: string;
  icon: ReactNode;
  title: string;
  text: string;
} & ({ link: LinkElement; onSelect?: never } | { onSelect: () => void; link?: never });

/** The few ways there are to begin something, each one with what it is for. */
export function OptionCards({ items }: { items: OptionCard[] }) {
  return (
    <ul className={styles.cards}>
      {items.map(({ id, icon, title, text, link, onSelect }) => {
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
              <button type="button" className={styles.card} onClick={onSelect}>
                {children}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
