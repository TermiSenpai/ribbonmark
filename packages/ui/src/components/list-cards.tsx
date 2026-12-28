import { cloneElement } from "react";
import type { LinkElement } from "../link.ts";
import { Badge } from "./badge.tsx";
import { Cover, type CoverProps } from "./cover.tsx";
import styles from "./list-cards.module.css";

export type ListCard = {
  id: string;
  name: string;
  meta: string;
  badge?: string | undefined;
  /** Its first works. */
  covers: CoverProps[];
  link: LinkElement;
};

const SHOWN = 3;

/** Lists of works, each one with its first covers. */
export function ListCards({ lists }: { lists: ListCard[] }) {
  return (
    <ul className={styles.cards}>
      {lists.map((list) => (
        <li key={list.id}>
          <span className={styles.covers}>
            {Array.from({ length: SHOWN }, (_, index) => {
              const cover = list.covers[index];
              return <span key={cover?.src ?? index}>{cover && <Cover {...cover} sizes="8rem" />}</span>;
            })}
          </span>
          <span className={styles.foot}>
            <span className={styles.text}>
              <h2>{cloneElement(list.link, { className: styles.link, children: list.name })}</h2>
              <span className={styles.meta}>{list.meta}</span>
            </span>
            {list.badge && <Badge tone="info">{list.badge}</Badge>}
          </span>
        </li>
      ))}
    </ul>
  );
}
