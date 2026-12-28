import { Search } from "lucide-react";
import { cloneElement, type KeyboardEvent, type ReactNode, type Ref, useEffect, useRef } from "react";
import { cx } from "../cx.ts";
import type { LinkElement } from "../link.ts";
import { Cover, type CoverProps } from "./cover.tsx";
import styles from "./search-results.module.css";

export type ResultRow = {
  id: string;
  title: ReactNode;
  detail?: string | undefined;
  /** Its words belong to a book, and are shown with its letter. */
  quote?: boolean;
  /** Language of those words. */
  language?: string | undefined;
  cover?: CoverProps;
  icon?: ReactNode;
} & ({ link: LinkElement; onSelect?: never } | { onSelect: () => void; link?: never });

export type ResultGroup = { id: string; title: string; more?: ReactNode; rows: ResultRow[] };

/** A box to write in and what is found under it. The arrows go through the results; Enter opens the first. */
export function SearchPanel({
  label,
  placeholder,
  value,
  onChange,
  hint,
  filters,
  groups,
  message,
  enterHint,
  variant = "page",
  inputRef,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  /** Key that closes it. */
  hint?: string;
  filters: ReactNode;
  groups: ResultGroup[];
  /** Shown when there is nothing to list. */
  message?: string | undefined;
  enterHint: string;
  variant?: "page" | "dialog";
  inputRef?: Ref<HTMLInputElement>;
}) {
  const results = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const rows = () => [...(results.current?.querySelectorAll<HTMLElement>("[data-result]") ?? [])];

  const handleKey = (event: KeyboardEvent) => {
    const list = rows();
    const current = list.indexOf(document.activeElement as HTMLElement);
    const isWriting = document.activeElement === input.current;
    if (event.key === "ArrowDown" && (isWriting || current !== -1)) {
      event.preventDefault();
      list[Math.min(list.length - 1, current + 1)]?.focus();
    } else if (event.key === "ArrowUp" && current !== -1) {
      event.preventDefault();
      if (current === 0) input.current?.focus();
      else list[current - 1]?.focus();
    } else if (event.key === "Enter" && isWriting) {
      event.preventDefault();
      list[0]?.click();
    }
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only moves the focus between controls that work by themselves.
    <div className={cx(styles.panel, variant === "dialog" && styles.dialog)} onKeyDown={handleKey}>
      <div className={styles.box}>
        <Search size="1.375rem" aria-hidden />
        <input
          ref={(element) => {
            input.current = element;
            if (typeof inputRef === "function") inputRef(element);
            else if (inputRef) inputRef.current = element;
          }}
          type="search"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          aria-label={label}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        {hint && <kbd aria-hidden>{hint}</kbd>}
      </div>
      <div className={styles.filters}>{filters}</div>
      <div ref={results} className={styles.results}>
        {groups.map((group, groupIndex) => (
          <section key={group.id} aria-label={group.title}>
            <header>
              <h2>{group.title}</h2>
              {group.more}
            </header>
            <ul>
              {group.rows.map((row, index) => (
                <li key={row.id}>
                  <Result row={row} hint={groupIndex === 0 && index === 0 ? enterHint : undefined} />
                </li>
              ))}
            </ul>
          </section>
        ))}
        {message && <p className={styles.message}>{message}</p>}
      </div>
    </div>
  );
}

function Result({ row, hint }: { row: ResultRow; hint: string | undefined }) {
  const props = {
    className: cx(styles.row, hint && styles.first),
    "data-result": true,
    children: (
      <>
        {row.cover ? (
          <span className={styles.cover}>
            <Cover {...row.cover} sizes="4rem" />
          </span>
        ) : (
          row.icon && <span className={styles.icon}>{row.icon}</span>
        )}
        <span className={styles.text}>
          <span className={row.quote ? styles.quote : styles.title} lang={row.language}>
            {row.title}
          </span>
          {row.detail && <span className={styles.detail}>{row.detail}</span>}
        </span>
        {hint && (
          <span className={styles.enter} aria-hidden>
            {hint}
          </span>
        )}
      </>
    ),
  };
  return row.link ? (
    cloneElement(row.link, props)
  ) : (
    <button {...props} type="button" onClick={row.onSelect} />
  );
}

/** Holds the search over the page that is open. */
export function SearchDialog({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the click only closes from the backdrop; Escape does it with the keyboard.
    <dialog
      ref={ref}
      className={styles.window}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {children}
    </dialog>
  );
}

/** What looks like a search box in the page and opens the search. */
export function SearchButton({
  label,
  shortcut,
  keys,
  onClick,
}: {
  label: string;
  /** The keys as they are read, and as the browser names them. */
  shortcut: string;
  keys: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className={styles.button} aria-keyshortcuts={keys} onClick={onClick}>
      <Search size="1.125rem" aria-hidden />
      <span>{label}</span>
      <kbd aria-hidden>{shortcut}</kbd>
    </button>
  );
}
