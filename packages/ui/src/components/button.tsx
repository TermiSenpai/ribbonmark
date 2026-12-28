import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cloneElement } from "react";
import { cx } from "../cx.ts";
import type { LinkElement } from "../link.ts";
import styles from "./button.module.css";

export type ButtonLook = "primary" | "secondary" | "outline" | "ghost" | "danger";
type Look = {
  variant?: ButtonLook;
  size?: "md" | "lg";
  block?: boolean;
  /** On phones only its icon is seen. The text goes inside a `span`. */
  iconOnPhone?: boolean;
};

export const buttonClass = (
  { variant = "secondary", size = "md", block, iconOnPhone }: Look,
  className?: string,
) =>
  cx(
    styles.button,
    styles[variant],
    size === "lg" && styles.lg,
    block && styles.block,
    iconOnPhone && styles.iconOnPhone,
    className,
  );

/** The look of an icon button, for parts that are a button of another kind. */
export const iconButtonClass = (tone: "plain" | "filled" = "plain") =>
  cx(styles.icon, tone === "filled" && styles.filled);

export type ButtonProps = Look & ButtonHTMLAttributes<HTMLButtonElement>;

export function Button({ variant, size, block, iconOnPhone, className, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={buttonClass(look({ variant, size, block, iconOnPhone }), className)}
    />
  );
}

/** Gives a link the look of a button. The link comes from outside because only the app knows its routes. */
export function ButtonLink({ link, children, ...rest }: Look & { link: LinkElement; children: ReactNode }) {
  return cloneElement(link, { className: buttonClass(rest, link.props.className), children });
}

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & {
  label: string;
  /** Keyboard shortcut, shown in the tooltip and announced. */
  shortcut?: string;
  /** With a background, next to larger buttons. */
  tone?: "plain" | "filled";
};

export function IconButton({ label, shortcut, tone, className, children, ...props }: IconButtonProps) {
  return (
    <button
      type="button"
      {...props}
      aria-label={label}
      aria-keyshortcuts={shortcut}
      title={shortcut ? `${label} (${shortcut.toUpperCase()})` : label}
      className={cx(iconButtonClass(tone), className)}
    >
      {children}
    </button>
  );
}

export function iconLink(link: LinkElement, label: string, icon: ReactNode, tone?: "plain" | "filled") {
  return cloneElement(link, {
    className: iconButtonClass(tone),
    children: icon,
    "aria-label": label,
    title: label,
  });
}

function look(value: { [K in keyof Look]: Look[K] | undefined }): Look {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined));
}
