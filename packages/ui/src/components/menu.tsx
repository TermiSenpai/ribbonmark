import {
  cloneElement,
  type KeyboardEvent,
  type ReactNode,
  type ToggleEvent,
  useId,
  useRef,
  useState,
} from "react";
import { cx } from "../cx.ts";
import type { LinkElement } from "../link.ts";
import { type ButtonLook, buttonClass } from "./button.tsx";
import styles from "./menu.module.css";

export type MenuItem =
  | "separator"
  | ({
      id: string;
      label: string;
      icon?: ReactNode;
      /** One of several options, with the chosen one marked. */
      checked?: boolean;
      danger?: boolean;
    } & ({ onSelect: () => void; link?: never } | { link: LinkElement; onSelect?: never }));

/** A button with a list of actions. The arrows move inside it and Escape goes back to the button. */
export function Menu({
  label,
  items,
  className,
  look,
  children,
}: {
  /** Name of the button, with the text that is seen in it if there is any. */
  label?: string;
  items: MenuItem[];
  /** Look of the button: the one of a class, or of a button with text. */
  className?: string | undefined;
  look?: ButtonLook;
  children: ReactNode;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const enter = useRef(false);
  const options = () => [...(menu.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
  const close = () => {
    button.current?.focus({ preventScroll: true });
    menu.current?.hidePopover();
  };

  const handleToggle = (event: ToggleEvent) => {
    const opens = event.newState === "open";
    setIsOpen(opens);
    if (!opens) return;
    if (!CSS.supports("position-area", "block-end")) place(menu.current, button.current);
    if (enter.current) options()[0]?.focus();
    enter.current = false;
  };
  const handleKey = (event: KeyboardEvent) => {
    const list = options();
    const current = list.indexOf(document.activeElement as HTMLElement);
    const moves: Record<string, number> = {
      ArrowDown: current + 1,
      ArrowUp: current <= 0 ? list.length - 1 : current - 1,
      Home: 0,
      End: list.length - 1,
    };
    const next = moves[event.key];
    if (next !== undefined) {
      event.preventDefault();
      list[next % list.length]?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") menu.current?.hidePopover();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className={look ? buttonClass({ variant: look }) : className}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        popoverTarget={id}
        onKeyDown={(event) => {
          enter.current = event.key === "Enter" || event.key === " ";
          if (event.key !== "ArrowDown") return;
          event.preventDefault();
          if (isOpen) options()[0]?.focus();
          else {
            enter.current = true;
            button.current?.click();
          }
        }}
      >
        {children}
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
        tabIndex={-1}
        className={styles.menu}
        onToggle={handleToggle}
        onKeyDown={handleKey}
      >
        {items.map((item, index) => {
          if (item === "separator") return <hr key={`line-${items[index + 1]}`} aria-hidden />;
          const isOption = item.checked !== undefined;
          const props = {
            className: cx(styles.item, item.danger && styles.danger),
            role: isOption ? "menuitemradio" : "menuitem",
            tabIndex: -1,
            ...(isOption && { "aria-checked": item.checked }),
            children: (
              <>
                {item.icon && <span className={styles.icon}>{item.icon}</span>}
                {item.label}
              </>
            ),
          };
          return item.link ? (
            cloneElement(item.link, { ...props, key: item.id })
          ) : (
            <button
              {...props}
              key={item.id}
              type="button"
              onClick={() => {
                close();
                item.onSelect();
              }}
            />
          );
        })}
      </div>
    </>
  );
}

/** For browsers that cannot place it next to its button by themselves. */
function place(menu: HTMLElement | null, button: HTMLElement | null) {
  if (!menu || !button) return;
  const from = button.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = menu;
  const below = from.bottom + height + 8 <= window.innerHeight;
  menu.style.insetBlockStart = `${below ? from.bottom + 4 : Math.max(8, from.top - height - 4)}px`;
  menu.style.insetInlineStart = `${Math.max(8, Math.min(from.right - width, window.innerWidth - width - 8))}px`;
}
