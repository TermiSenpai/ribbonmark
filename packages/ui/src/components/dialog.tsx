import { type ReactNode, useEffect, useId, useRef } from "react";
import { cx } from "../cx.ts";
import styles from "./dialog.module.css";

/** Asks for something before going on. It opens when it is shown and closes with Escape or outside. */
export function Dialog({
  title,
  text,
  onClose,
  actions,
  wide = false,
  children,
}: {
  title: string;
  text?: ReactNode;
  onClose: () => void;
  actions: ReactNode;
  /** For something to look at. */
  wide?: boolean;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  const titleId = useId();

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
      className={cx(styles.dialog, wide && styles.wide)}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => {
        pressedOutside.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && pressedOutside.current) onClose();
      }}
    >
      <div className={styles.content}>
        <div className={styles.text}>
          <h1 id={titleId}>{title}</h1>
          {text && <p>{text}</p>}
        </div>
        {children}
        <div className={styles.actions}>{actions}</div>
      </div>
    </dialog>
  );
}
