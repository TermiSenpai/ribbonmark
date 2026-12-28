import { cx } from "../cx.ts";
import styles from "./cover.module.css";

export type CoverProps = {
  title: string;
  authors?: string | undefined;
  src?: string | undefined;
  /** The same cover in several widths, and the width it is shown at. */
  srcSet?: string | undefined;
  sizes?: string | undefined;
  /** Leave it out where the title is already written next to the cover. */
  alt?: string;
  className?: string | undefined;
  eager?: boolean;
};

/** A work's cover or, if it has none, one made from its title with a colour of its own. */
export function Cover({ title, authors, src, srcSet, sizes, alt = "", className, eager }: CoverProps) {
  if (src) {
    return (
      <img
        className={cx(styles.cover, className)}
        sizes={sizes}
        srcSet={srcSet}
        src={src}
        alt={alt}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
      />
    );
  }
  const look = { className: cx(styles.cover, styles.generated, className), "data-tone": toneOf(title) };
  const text = (
    <>
      <span className={styles.title}>{title}</span>
      {authors && <span className={styles.authors}>{authors}</span>}
    </>
  );
  return alt ? (
    <div {...look} role="img" aria-label={alt}>
      {text}
    </div>
  ) : (
    <div {...look} aria-hidden>
      {text}
    </div>
  );
}

const TONES = 3;

function toneOf(title: string) {
  let hash = 0;
  for (const char of title) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return hash % TONES;
}
