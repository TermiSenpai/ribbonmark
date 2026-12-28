import { EyeOff, Film, Image, ImagePlay } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "../cx.ts";
import styles from "./album.module.css";

const icons = { image: Image, animation: ImagePlay, video: Film };

export type AlbumTile = {
  id: string;
  kind: keyof typeof icons;
  /** What is seen, for who does not see it. */
  name: string;
  caption: string;
  /** Without a picture, a video shows only its icon. */
  src: string | undefined;
  /** It was hidden in the text: it is only seen by asking. */
  hidden?: string | undefined;
  onOpen: () => void;
};

/** Pictures and videos of a work, the first one larger. */
export function AlbumGrid({ tiles, compact = false }: { tiles: AlbumTile[]; compact?: boolean }) {
  return (
    <ul className={cx(styles.grid, compact && styles.compact)}>
      {tiles.map((tile) => {
        const Icon = icons[tile.kind];
        return (
          <li key={tile.id}>
            <button type="button" className={styles.tile} onClick={tile.onOpen}>
              {tile.src && !tile.hidden ? (
                <img src={tile.src} alt={tile.name} loading="lazy" decoding="async" />
              ) : (
                <span className={styles.blank}>
                  {tile.hidden ? <EyeOff size="1.75rem" aria-hidden /> : <Icon size="1.75rem" aria-hidden />}
                  <span>{tile.hidden ?? tile.name}</span>
                </span>
              )}
              <span className={styles.caption}>
                <Icon size="1rem" aria-hidden />
                <span>{tile.caption}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Tells that something is being kept out of sight, and why. */
export function HiddenNotice({ title, text, action }: { title: string; text: string; action: ReactNode }) {
  return (
    <div className={styles.notice}>
      <EyeOff size="1.375rem" aria-hidden />
      <div>
        <strong>{title}</strong>
        <p>{text}</p>
      </div>
      {action}
    </div>
  );
}
