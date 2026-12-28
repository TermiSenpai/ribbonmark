import styles from "./chapter-review.module.css";
import { Checkbox } from "./form-controls.tsx";
import { ReorderList } from "./reorder-list.tsx";

export type ReviewRow = {
  id: string;
  /** How it is called when it is spoken of. */
  name: string;
  number: string;
  title: string;
  /** Its title is not its own: it says that it has none. */
  untitled?: boolean;
  detail: string;
  /** Something is wrong with it. */
  warning?: boolean;
  included: boolean;
  selected: boolean;
};

/** Chapters before they are in the library: which ones, in what order, and the ones to do something with. */
export function ChapterReview({
  rows,
  labels,
  handles = "start",
  onInclude,
  onSelect,
  onMove,
}: {
  rows: ReviewRow[];
  labels: {
    include: (name: string) => string;
    handle: (name: string) => string;
    moved: (name: string, place: number, total: number) => string;
  };
  handles?: "start" | "end";
  onInclude: (id: string, included: boolean) => void;
  onSelect: (id: string) => void;
  onMove: (id: string, to: number) => void;
}) {
  return (
    <div className={styles.review}>
      <ReorderList
        handles={handles}
        labels={labels}
        onMove={onMove}
        items={rows.map((row) => ({
          id: row.id,
          name: row.name,
          current: row.selected,
          content: (
            <div className={styles.row} data-excluded={!row.included || undefined}>
              <Checkbox
                label={labels.include(row.name)}
                checked={row.included}
                onChange={(included) => onInclude(row.id, included)}
              />
              <button type="button" aria-pressed={row.selected} onClick={() => onSelect(row.id)}>
                <span className={styles.number}>{row.number}</span>
                <span className={styles.title} data-untitled={row.untitled || undefined}>
                  {row.title}
                </span>
                <span className={styles.detail} data-warning={row.warning || undefined}>
                  {row.detail}
                </span>
              </button>
            </div>
          ),
        }))}
      />
    </div>
  );
}
