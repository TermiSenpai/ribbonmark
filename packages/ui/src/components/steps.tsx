import styles from "./steps.module.css";

/** Where something done in several screens is. On phones only the lines are seen. */
export function Steps({
  label,
  steps,
  current,
}: {
  label: string;
  steps: { id: string; label: string }[];
  current: string;
}) {
  const place = steps.findIndex(({ id }) => id === current);
  return (
    <ol className={styles.steps} aria-label={label}>
      {steps.map((step, index) => (
        <li
          key={step.id}
          data-done={index <= place || undefined}
          aria-current={index === place ? "step" : undefined}
        >
          <span>{step.label}</span>
        </li>
      ))}
    </ol>
  );
}
