import { useState } from "react";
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
  /** Not for everyone: it is out of focus unless whoever reads asked to see them all. */
  sensitive?: boolean | undefined;
  /** Brings a sensitive one into focus. Without it, it is only seen where there is one. */
  reveal?: { label: string; onReveal: () => void } | undefined;
};

/** A work's cover or, if it has none or it does not arrive, one made from its title with a colour of its own. */
export function Cover(props: CoverProps) {
  const { title, authors, srcSet, sizes, alt = "", className, eager, sensitive, reveal } = props;
  const [missing, setMissing] = useState<string>();
  const src = props.src === missing ? undefined : props.src;
  if (src && sensitive && reveal) {
    return (
      <span className={styles.veiled}>
        <Cover {...props} reveal={undefined} />
        <button type="button" onClick={reveal.onReveal}>
          {reveal.label}
        </button>
      </span>
    );
  }
  if (src) {
    return (
      <img
        className={cx(styles.cover, sensitive && styles.sensitive, className)}
        sizes={sizes && onAnyScreen(sizes)}
        srcSet={srcSet}
        src={src}
        alt={alt}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        onError={() => setMissing(src)}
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

/** Past this width everything grows with the screen, and `sizes` does not know it: it measures as at the start. */
const DESIGNED_WIDTH = 1920;

/** Asks for a cover as large as it will be on a big screen. The last measure is the one without conditions. */
export const onAnyScreen = (sizes: string) =>
  sizes.replace(/([\d.]+)rem$/, (rem, size) => {
    const share = (Number(size) * 16 * 100) / DESIGNED_WIDTH;
    return `max(${rem}, ${share.toFixed(2)}vw)`;
  });

const TONES = 3;

function toneOf(title: string) {
  let hash = 0;
  for (const char of title) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return hash % TONES;
}
