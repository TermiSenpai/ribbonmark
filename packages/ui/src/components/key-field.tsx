import { type KeyboardEvent, useState } from "react";
import { cx } from "../cx.ts";
import styles from "./settings.module.css";

/** A key that can be changed: press the button and then the new key. Escape leaves it as it was. */
export function KeyField({
  label,
  value,
  waiting,
  onChange,
}: {
  /** What the key does. */
  label: string;
  /** The key, as it is written on the keyboard. */
  value: string;
  /** What it says while it waits for the new one. */
  waiting: string;
  /** The new key, named as in `KeyboardEvent.key` and in lower case. */
  onChange: (key: string) => void;
}) {
  const [isWaiting, setWaiting] = useState(false);
  const take = (event: KeyboardEvent) => {
    if (!isWaiting || event.key === "Tab") return;
    if (["Shift", "Control", "Alt", "AltGraph", "Meta"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    setWaiting(false);
    if (event.key !== "Escape") onChange(event.key.toLowerCase());
  };
  return (
    <button
      type="button"
      className={cx(styles.key, isWaiting && styles.waiting)}
      aria-label={`${label}: ${isWaiting ? waiting : value}`}
      onClick={() => setWaiting(true)}
      onKeyDown={take}
      onBlur={() => setWaiting(false)}
    >
      {isWaiting ? waiting : <kbd>{value}</kbd>}
    </button>
  );
}
