import type { ReactElement, ReactNode } from "react";

/** A link made outside, because only the app knows its routes. The component gives it its look and content. */
export type LinkElement = ReactElement<{
  className?: string | undefined;
  children?: ReactNode;
  "aria-current"?: "page" | "true" | undefined;
  "aria-label"?: string | undefined;
  title?: string | undefined;
  onClick?: (() => void) | undefined;
}>;
