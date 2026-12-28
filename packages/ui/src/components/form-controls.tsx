import { ChevronDown, Minus, Plus } from "lucide-react";
import { type ReactNode, useId } from "react";
import { cx } from "../cx.ts";
import styles from "./form-controls.module.css";

type Option<T extends string> = { value: T; label: string };

/** One choice out of a few, all in view. */
export function ChipGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  hideLabel = false,
}: {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  /** The options explain themselves; only screen readers get the label. */
  hideLabel?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className={styles.group}>
      <legend className={hideLabel ? styles.hidden : styles.label}>{label}</legend>
      <div className={styles.chips}>
        {options.map((option) => (
          <label key={option.value} className={styles.chip}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Reader themes, each one painted with its own colours. */
export function ThemePicker<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className={styles.group}>
      <legend className={styles.label}>{label}</legend>
      <div className={styles.themes}>
        {options.map((option) => (
          <label key={option.value} className={styles.theme}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span className={styles.sample} data-reader-theme={option.value} aria-hidden>
              Aa
            </span>
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function SelectField<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className={styles.group}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <div className={styles.select}>
        <select id={id} value={value} onChange={(event) => onChange(event.target.value as T)}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown size={18} aria-hidden />
      </div>
    </div>
  );
}

export type SliderProps = {
  label: string;
  /** The value as it is read, with its unit. */
  valueText: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
};

export function SliderField({ label, valueText, ...range }: SliderProps) {
  const id = useId();
  return (
    <div className={styles.group}>
      <div className={styles.row}>
        <label className={styles.label} htmlFor={id}>
          {label}
        </label>
        <span className={styles.value} aria-hidden>
          {valueText}
        </span>
      </div>
      <Range id={id} valueText={valueText} {...range} />
    </div>
  );
}

export function Range({
  valueText,
  value,
  min,
  max,
  step,
  onChange,
  tone = "accent",
  ...rest
}: Omit<SliderProps, "label"> & { id?: string; "aria-label"?: string; tone?: "accent" | "progress" }) {
  const filled = max === min ? 0 : ((value - min) / (max - min)) * 100;
  return (
    <input
      {...rest}
      type="range"
      className={cx(styles.range, tone === "progress" && styles.progress)}
      style={{ "--filled": `${filled}%` } as React.CSSProperties}
      min={min}
      max={max}
      step={step}
      value={value}
      aria-valuetext={valueText}
      onChange={(event) => onChange(event.target.valueAsNumber)}
    />
  );
}

export function StepperField({
  label,
  valueText,
  value,
  min,
  max,
  step,
  onChange,
  increaseLabel,
  decreaseLabel,
}: SliderProps & {
  increaseLabel: string;
  decreaseLabel: string;
}) {
  const move = (by: number) => onChange(Math.min(max, Math.max(min, Number((value + by).toFixed(4)))));
  const button = (text: string, by: number, disabled: boolean, icon: ReactNode) => (
    <button type="button" aria-label={text} title={text} disabled={disabled} onClick={() => move(by)}>
      {icon}
    </button>
  );
  return (
    <fieldset className={cx(styles.group, styles.row)}>
      <legend className={styles.hidden}>{label}</legend>
      <span className={styles.label} aria-hidden>
        {label}
      </span>
      <div className={styles.stepper}>
        {button(decreaseLabel, -step, value <= min, <Minus size={16} aria-hidden />)}
        <output>{valueText}</output>
        {button(increaseLabel, step, value >= max, <Plus size={16} aria-hidden />)}
      </div>
    </fieldset>
  );
}
