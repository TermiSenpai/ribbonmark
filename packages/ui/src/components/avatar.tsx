import styles from "./avatar.module.css";

/** Whoever uses the app, by the first letter of their name, which is always written beside it. */
export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" }) {
  const [first] = new Intl.Segmenter().segment(name.trim());
  return (
    <span className={styles.avatar} data-size={size} aria-hidden>
      {first?.segment.toLocaleUpperCase()}
    </span>
  );
}
