import { FileText } from "lucide-react";
import { useEffect, useRef } from "react";
import styles from "./page-grid.module.css";

export type PageThumb = {
  id: string;
  number: number;
  label: string;
  /** Without a picture it is a page of text. */
  src: string | undefined;
  /** On screen now. */
  current: boolean;
  onOpen: () => void;
};

/** Small copies of the pages of a chapter, with the ones on screen marked. */
export function PageGrid({ pages }: { pages: PageThumb[] }) {
  const grid = useRef<HTMLUListElement>(null);
  // Page 150 is not to be looked for by hand each time.
  useEffect(() => {
    grid.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "center" });
  }, []);
  return (
    <ul ref={grid} className={styles.grid}>
      {pages.map((page) => (
        <li key={page.id}>
          <button
            type="button"
            className={styles.page}
            aria-label={page.label}
            aria-current={page.current ? "page" : undefined}
            onClick={page.onOpen}
          >
            {page.src ? (
              <img src={page.src} alt="" loading="lazy" decoding="async" />
            ) : (
              <span className={styles.text}>
                <FileText size="1.5rem" aria-hidden />
              </span>
            )}
            <span className={styles.number}>{page.number}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
