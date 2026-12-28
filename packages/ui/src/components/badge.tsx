import { AudioLines, Clock, Film, Image, ImagePlay } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./badge.module.css";

export type BadgeTone = "neutral" | "accent" | "info" | "success" | "warning" | "danger";

export function Badge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span className={styles.badge} data-tone={tone}>
      {children}
    </span>
  );
}

const icons = { images: Image, animations: ImagePlay, videos: Film, audios: AudioLines, time: Clock };
export type CountItem = { kind: keyof typeof icons; label: string };

/** What a work has besides its text. */
export function Counts({ items }: { items: CountItem[] }) {
  if (items.length === 0) return null;
  return (
    <ul className={styles.counts}>
      {items.map(({ kind, label }) => {
        const Icon = icons[kind];
        return (
          <li key={kind}>
            <Icon size="1rem" aria-hidden />
            {label}
          </li>
        );
      })}
    </ul>
  );
}
