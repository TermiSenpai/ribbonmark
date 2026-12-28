import type { ButtonHTMLAttributes, ReactElement, ReactNode } from "react";
import { cloneElement } from "react";
import { cx } from "../cx.ts";
import styles from "./button.module.css";

type Look = {
  variant?: "primary" | "secondary" | "outline" | "ghost";
  size?: "md" | "lg";
  block?: boolean;
};

const buttonClass = ({ variant = "secondary", size = "md", block }: Look, className?: string) =>
  cx(styles.button, styles[variant], size === "lg" && styles.lg, block && styles.block, className);

export type ButtonProps = Look & ButtonHTMLAttributes<HTMLButtonElement>;

export function Button({ variant, size, block, className, ...props }: ButtonProps) {
  return (
    <button type="button" {...props} className={buttonClass(look({ variant, size, block }), className)} />
  );
}

/** Gives a link the look of a button. The link comes from outside because only the app knows its routes. */
export function ButtonLink({
  link,
  children,
  ...rest
}: Look & { link: ReactElement<{ className?: string; children?: ReactNode }>; children: ReactNode }) {
  return cloneElement(link, { className: buttonClass(rest, link.props.className), children });
}

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & {
  label: string;
  /** Keyboard shortcut, shown in the tooltip and announced. */
  shortcut?: string;
};

export function IconButton({ label, shortcut, className, children, ...props }: IconButtonProps) {
  return (
    <button
      type="button"
      {...props}
      aria-label={label}
      aria-keyshortcuts={shortcut}
      title={shortcut ? `${label} (${shortcut.toUpperCase()})` : label}
      className={cx(styles.icon, className)}
    >
      {children}
    </button>
  );
}

export function iconLink(
  link: ReactElement<{ className?: string; children?: ReactNode; "aria-label"?: string; title?: string }>,
  label: string,
  icon: ReactNode,
) {
  return cloneElement(link, { className: styles.icon!, children: icon, "aria-label": label, title: label });
}

function look(value: { [K in keyof Look]: Look[K] | undefined }): Look {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined));
}
