import type { ReactNode, Ref } from "react";
import styles from "./chapter-frame.module.css";

/**
 * Holds a chapter and what comes after it. With one or two columns, or with its
 * own screens, it shows one at a time and a tracker turns them; without them, the chapter goes on down the page.
 */
export function ChapterFrame({
  ref,
  columns,
  direction,
  end,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  columns: 0 | 1 | 2 | "screens";
  /** Side that the next screen comes from. */
  direction?: "ltr" | "rtl" | undefined;
  end: ReactNode;
  children: ReactNode;
}) {
  return (
    <div ref={ref} className={styles.frame} {...(columns !== 0 && { "data-paged": columns })} dir={direction}>
      {children}
      <div className={styles.end} dir="ltr">
        {end}
      </div>
    </div>
  );
}
