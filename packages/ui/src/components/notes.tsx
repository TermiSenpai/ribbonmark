import { Bookmark, Check, Pencil, Trash2 } from "lucide-react";
import { cloneElement, type ReactElement, type ReactNode, type Ref, useId } from "react";
import { cx } from "../cx.ts";
import { IconButton } from "./button.tsx";
import styles from "./notes.module.css";

type LinkElement = ReactElement<{ className?: string; children?: ReactNode }>;

/** Colours of the highlights. With `none` it filters, and pressing the chosen one again takes it off. */
export function ColorDots<T extends string>({
  label,
  options,
  value,
  onChange,
  optional = false,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T | null) => void;
  optional?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className={styles.dots}>
      <legend className={styles.hidden}>{label}</legend>
      {options.map((option) => (
        <label key={option.value} className={styles.dot} title={option.label}>
          <input
            type={optional ? "checkbox" : "radio"}
            name={name}
            checked={option.value === value}
            onChange={() => onChange(optional && option.value === value ? null : option.value)}
          />
          <span data-color={option.value} aria-hidden />
          <span className={styles.hidden}>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

export type NoteCardProps = {
  color: string;
  quote: string;
  /** Language of the quote, when it is not the one of the interface. */
  language?: string | undefined;
  note: string;
  source: string;
  /** Leads to its place in the text. Without it, the text is gone. */
  link?: LinkElement | undefined;
  /** Shown instead of the note while it is being written. */
  editor?: ReactNode;
  labels: { edit: string; remove: string };
  onEdit: () => void;
  onRemove: () => void;
};

/** A passage the reader marked, and what they wrote about it. */
export function NoteCard(props: NoteCardProps) {
  const { color, quote, language, note, source, link, editor, labels, onEdit, onRemove } = props;
  const text = (
    <span className={styles.quote} lang={language}>
      {quote}
    </span>
  );
  return (
    <article className={styles.card} data-color={color}>
      {link ? cloneElement(link, { className: styles.link!, children: text }) : text}
      {editor || (
        <>
          {note && <p className={styles.note}>{note}</p>}
          <footer className={styles.foot}>
            <span>{source}</span>
            <span className={styles.tools}>
              <IconButton label={labels.edit} onClick={onEdit}>
                <Pencil size="1.125rem" aria-hidden />
              </IconButton>
              <IconButton label={labels.remove} onClick={onRemove}>
                <Trash2 size="1.125rem" aria-hidden />
              </IconButton>
            </span>
          </footer>
        </>
      )}
    </article>
  );
}

export function NoteEditor<T extends string>({
  value,
  onChange,
  colors,
  labels,
  maxLength,
  onRemove,
  onDone,
  ref,
}: {
  value: string;
  onChange: (value: string) => void;
  colors: { options: { value: T; label: string }[]; value: T | null; onChange: (value: T | null) => void };
  labels: { note: string; placeholder: string; color: string; remove: string; done: string };
  maxLength: number;
  onRemove: () => void;
  onDone: () => void;
  ref?: Ref<HTMLTextAreaElement>;
}) {
  return (
    <div className={styles.editor}>
      <textarea
        ref={ref}
        rows={3}
        aria-label={labels.note}
        placeholder={labels.placeholder}
        maxLength={maxLength}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" && !(event.key === "Enter" && (event.ctrlKey || event.metaKey))) return;
          event.preventDefault();
          event.stopPropagation();
          onDone();
        }}
      />
      <div className={styles.foot}>
        <ColorDots label={labels.color} {...colors} />
        <span className={styles.tools}>
          <IconButton label={labels.remove} onClick={onRemove}>
            <Trash2 size="1.125rem" aria-hidden />
          </IconButton>
          <IconButton label={labels.done} onClick={onDone}>
            <Check size="1.25rem" aria-hidden />
          </IconButton>
        </span>
      </div>
    </div>
  );
}

/** Cards of different heights in as many columns as fit, read from left to right. */
export function NoteGrid({ children, narrow = false }: { children: ReactNode; narrow?: boolean }) {
  return <ul className={cx(styles.grid, narrow && styles.narrow)}>{children}</ul>;
}

export function BookmarkRow({
  title,
  quote,
  language,
  meta,
  link,
  removeLabel,
  onRemove,
}: {
  title?: string | undefined;
  quote: string;
  language?: string | undefined;
  meta?: string | undefined;
  link?: LinkElement | undefined;
  removeLabel: string;
  onRemove: () => void;
}) {
  const content = (
    <span className={styles.place}>
      {title && <strong>{title}</strong>}
      <span className={title ? styles.small : styles.quote} lang={language}>
        {quote}
      </span>
    </span>
  );
  return (
    <div className={styles.bookmark}>
      <Bookmark size="1.25rem" aria-hidden />
      {link ? cloneElement(link, { className: styles.link!, children: content }) : content}
      {meta && <span className={styles.small}>{meta}</span>}
      <IconButton label={removeLabel} onClick={onRemove}>
        <Trash2 size="1.125rem" aria-hidden />
      </IconButton>
    </div>
  );
}
