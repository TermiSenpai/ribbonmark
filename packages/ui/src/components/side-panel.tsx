import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { cx } from "../cx.ts";
import { IconButton } from "./button.tsx";
import styles from "./side-panel.module.css";

/** Above this width there is room for the panel next to the text. */
export const SIDE_PANEL_QUERY = "(width >= 64rem)";

/** Next to the content on wide screens; a sheet over it on small ones. */
export function SidePanel({
  title,
  closeLabel,
  onClose,
  inPage = false,
  children,
}: {
  title: string;
  closeLabel: string;
  onClose: () => void;
  /** Takes the whole height, because the page has no bars above and below. */
  inPage?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const wide = window.matchMedia(SIDE_PANEL_QUERY);
    const open = () => {
      if (dialog.open) dialog.close();
      if (wide.matches) dialog.show();
      else dialog.showModal();
    };
    const opener = document.activeElement;
    open();
    wide.addEventListener("change", open);
    return () => {
      wide.removeEventListener("change", open);
      dialog.close();
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the click only closes from the backdrop; Escape and the button do it with the keyboard.
    <dialog
      ref={ref}
      className={cx(styles.panel, inPage && styles.inPage)}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.content}>
        <header className={styles.head}>
          <h2 id={titleId}>{title}</h2>
          <IconButton label={closeLabel} onClick={onClose}>
            <X size="1.25rem" aria-hidden />
          </IconButton>
        </header>
        {children}
      </div>
    </dialog>
  );
}
