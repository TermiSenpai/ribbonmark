import { Check, ChevronDown, Minus, Plus, Search } from "lucide-react";
import {
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type TextareaHTMLAttributes,
  useEffect,
  useId,
  useRef,
} from "react";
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

/** One choice out of a few, each one with only its icon. */
export function ViewSwitch<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: (Option<T> & { icon: ReactNode })[];
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className={styles.views}>
      <legend className={styles.hidden}>{label}</legend>
      {options.map((option) => (
        <label key={option.value} className={styles.view} title={option.label}>
          <input
            type="radio"
            name={name}
            aria-label={option.label}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          {option.icon}
        </label>
      ))}
    </fieldset>
  );
}

/** Any number of choices out of a few, all in view. */
export function ChipChecks<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Option<T>[];
  value: readonly T[];
  onChange: (value: T[]) => void;
}) {
  return (
    <fieldset className={styles.group}>
      <legend className={styles.label}>{label}</legend>
      <div className={styles.chips}>
        {options.map((option) => (
          <label key={option.value} className={styles.chip}>
            <input
              type="checkbox"
              checked={value.includes(option.value)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...value, option.value]
                    : value.filter((other) => other !== option.value),
                )
              }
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
  hideLabel = false,
}: {
  label: string;
  /** `sample` is the theme it is painted with, if it is not the one it is called after. */
  options: (Option<T> & { sample?: string })[];
  value: T;
  onChange: (value: T) => void;
  hideLabel?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className={styles.group}>
      <legend className={hideLabel ? styles.hidden : styles.label}>{label}</legend>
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
            <span className={styles.sample} data-reader-theme={option.sample ?? option.value} aria-hidden>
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
  hideLabel = false,
}: {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Where what is beside it already says what it is. */
  hideLabel?: boolean;
}) {
  const id = useId();
  return (
    <div className={styles.group}>
      <label className={hideLabel ? styles.hidden : styles.label} htmlFor={id}>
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
        <ChevronDown size="1.125rem" aria-hidden />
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
  direction,
  ...rest
}: Omit<SliderProps, "label"> & {
  id?: string;
  "aria-label"?: string;
  tone?: "accent" | "progress";
  direction?: "ltr" | "rtl" | undefined;
}) {
  const filled = max === min ? 0 : ((value - min) / (max - min)) * 100;
  return (
    <input
      {...rest}
      type="range"
      dir={direction}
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
        {button(decreaseLabel, -step, value <= min, <Minus size="1rem" aria-hidden />)}
        <output>{valueText}</output>
        {button(increaseLabel, step, value >= max, <Plus size="1rem" aria-hidden />)}
      </div>
    </fieldset>
  );
}

/** Turns something on or off, where what it is is already written beside it. */
export function Switch({
  label,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <input
      type="checkbox"
      // biome-ignore lint/a11y/useAriaPropsForRole: a real checkbox already says whether it is on.
      role="switch"
      className={styles.switch}
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}

/** Something that is on or off, with what it does. */
export function SwitchRow({
  label,
  text,
  checked,
  onChange,
  divided = false,
}: {
  label: string;
  text?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** With a line under it, for lists of settings. */
  divided?: boolean;
}) {
  const id = useId();
  return (
    <div className={cx(styles.switchRow, divided && styles.divided)}>
      <label htmlFor={id}>
        <span className={cx(styles.switchLabel, text && styles.strong)}>{label}</span>
        {text && (
          <span id={`${id}-text`} className={styles.value}>
            {text}
          </span>
        )}
      </label>
      <input
        id={id}
        type="checkbox"
        // biome-ignore lint/a11y/useAriaPropsForRole: a real checkbox already says whether it is on.
        role="switch"
        className={styles.switch}
        checked={checked}
        aria-describedby={text ? `${id}-text` : undefined}
        onChange={(event) => onChange(event.target.checked)}
      />
    </div>
  );
}

/** A tick. `children` is its label, or `label` when it is written elsewhere. */
export function Checkbox({
  label,
  children,
  checked,
  partial = false,
  onChange,
}: {
  label?: string;
  children?: ReactNode;
  checked: boolean;
  /** Some of what it stands for is chosen. */
  partial?: boolean;
  onChange: (checked: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = partial;
  }, [partial]);
  return (
    <label className={styles.checkbox}>
      <span className={styles.box}>
        <input
          ref={ref}
          type="checkbox"
          aria-label={label}
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        {partial ? <Minus size="0.9375rem" aria-hidden /> : <Check size="0.9375rem" aria-hidden />}
      </span>
      {children}
    </label>
  );
}

type TextInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "className"> & {
  value: string;
  onChange: (value: string) => void;
  ref?: Ref<HTMLInputElement>;
};

export function TextField({
  label,
  hint,
  error,
  onChange,
  ...input
}: TextInputProps & { label: string; hint?: string | undefined; error?: string | undefined }) {
  const id = useId();
  const help = error ?? hint;
  return (
    <div className={styles.group}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <input
        type="text"
        {...input}
        id={id}
        className={styles.field}
        aria-invalid={error ? true : undefined}
        aria-describedby={help ? `${id}-help` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {help && (
        <span id={`${id}-help`} className={cx(styles.value, error && styles.error)}>
          {help}
        </span>
      )}
    </div>
  );
}

/** Several lines of text. Grows with what is written in it. */
export function TextAreaField({
  label,
  hint,
  onChange,
  ...input
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value" | "className"> & {
  label: string;
  hint?: ReactNode;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className={styles.group}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <textarea
        rows={2}
        {...input}
        id={id}
        className={cx(styles.field, styles.lines)}
        aria-describedby={hint ? `${id}-help` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint && (
        <span id={`${id}-help`} className={styles.value}>
          {hint}
        </span>
      )}
    </div>
  );
}

export function SearchField({ label, onChange, ...input }: TextInputProps & { label: string }) {
  return (
    <div className={styles.search}>
      <Search size="1.125rem" aria-hidden />
      <input
        type="search"
        autoComplete="off"
        spellCheck={false}
        {...input}
        className={styles.field}
        aria-label={label}
        placeholder={input.placeholder ?? label}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

/** A field with what helps to fill it in beside it, whatever is written under it. */
export function FieldWithButton({ button, children }: { button: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.withButton}>
      {children}
      {button}
    </div>
  );
}
