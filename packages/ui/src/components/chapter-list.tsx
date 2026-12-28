import { Check } from "lucide-react";
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { cx } from "../cx.ts";
import styles from "./chapter-list.module.css";
import { ProgressBar } from "./progress-bar.tsx";

export type ChapterItem = {
  id: string;
  title: string;
  meta: string;
  progress: number;
  finished: boolean;
  isNew: boolean;
  current: boolean;
  /** Parts of the chapter, shown under it. */
  sections?: { id: string; title: string; current: boolean; onSelect: () => void }[];
  link: ReactElement<{ className?: string; children?: ReactNode; "aria-current"?: "true" | undefined }>;
};

export function ChapterList({
  items,
  labels,
}: {
  items: ChapterItem[];
  labels: { finished: string; isNew: string; progress: string };
}) {
  return (
    <ol className={styles.list}>
      {items.map((item) => (
        <li key={item.id}>
          {cloneElement(item.link, {
            className: cx(styles.item, item.current && styles.current),
            "aria-current": item.current ? "true" : undefined,
            children: (
              <>
                <span className={styles.text}>
                  <strong>{item.title}</strong>
                  <span className={styles.meta}>{item.meta}</span>
                  {!item.finished && item.progress > 0 && (
                    <ProgressBar value={item.progress} label={labels.progress} />
                  )}
                </span>
                {item.finished ? (
                  <Check className={styles.done} size="1.125rem" role="img" aria-label={labels.finished} />
                ) : (
                  item.isNew && <span className={styles.badge}>{labels.isNew}</span>
                )}
              </>
            ),
          })}
          {item.sections && item.sections.length > 0 && (
            <ol className={styles.sections}>
              {item.sections.map((section) => (
                <li key={section.id}>
                  <button
                    type="button"
                    aria-current={section.current ? "true" : undefined}
                    onClick={section.onSelect}
                  >
                    {section.title}
                  </button>
                </li>
              ))}
            </ol>
          )}
        </li>
      ))}
    </ol>
  );
}
