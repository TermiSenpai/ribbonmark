import { Star } from "lucide-react";
import { type ReactNode, useId } from "react";
import { cx } from "../cx.ts";
import styles from "./rating.module.css";

const STARS = [1, 2, 3, 4, 5];

/** A rating from one to five stars. Null while there is none. */
export function RatingField({
  label,
  value,
  valueText,
  clearLabel,
  onChange,
}: {
  label: string;
  value: number | null;
  /** The value as it is said: "4 de 5", or that there is none. */
  valueText: string;
  clearLabel: string;
  onChange: (value: number | null) => void;
}) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <div className={styles.line}>
        <span className={styles.stars}>
          {STARS.map((star) => (
            <Star key={star} className={cx(star <= (value ?? 0) && styles.filled)} aria-hidden />
          ))}
          <input
            id={id}
            type="range"
            min={0}
            max={STARS.length}
            step={1}
            value={value ?? 0}
            aria-valuetext={valueText}
            onChange={(event) => onChange(event.target.valueAsNumber || null)}
          />
        </span>
        {value !== null && (
          <button type="button" className={styles.clear} onClick={() => onChange(null)}>
            {clearLabel}
          </button>
        )}
      </div>
    </div>
  );
}

/** What someone thought of a work, only to be read. */
export function RatingText({ value, label }: { value: number; label: ReactNode }) {
  return (
    <span className={styles.text}>
      <Star size="1rem" className={styles.filled} aria-hidden />
      <span aria-hidden>{value}</span>
      <span className={styles.said}>{label}</span>
    </span>
  );
}
