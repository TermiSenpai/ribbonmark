import type { Media } from "@app/content";
import { X } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { ReaderLabels } from "./labels.ts";
import styles from "./media-view.module.css";

type Props = { media: Media; assetUrl: (src: string) => string; labels: ReaderLabels };

export function MediaView({ media, assetUrl, labels }: Props) {
  const [failed, setFailed] = useState(false);
  const text = media.caption || media.credit;
  return (
    <figure className={styles.figure} data-kind={media.kind}>
      {failed ? (
        <div className={styles.failed} style={shape(media)}>
          <p>{labels.mediaFailed}</p>
          {media.alt && <p>{media.alt}</p>}
          <button type="button" onClick={() => setFailed(false)}>
            {labels.retry}
          </button>
        </div>
      ) : (
        <Player media={media} src={assetUrl(media.src)} labels={labels} onError={() => setFailed(true)} />
      )}
      {text && (
        <figcaption>
          {media.caption}
          {media.credit && <span> {media.credit}</span>}
        </figcaption>
      )}
    </figure>
  );
}

function Player({
  media,
  src,
  labels,
  onError,
}: {
  media: Media;
  src: string;
  labels: ReaderLabels;
  onError: () => void;
}) {
  if (media.kind === "video") {
    return (
      // biome-ignore lint/a11y/useMediaCaption: the author may not have written captions; the description is the fallback.
      <video
        className={styles.video}
        style={shape(media)}
        src={src}
        controls
        playsInline
        preload="metadata"
        aria-label={media.alt}
        onError={onError}
      />
    );
  }
  if (media.kind === "audio") {
    return (
      // biome-ignore lint/a11y/useMediaCaption: the description says what it is.
      <audio
        className={styles.audio}
        src={src}
        controls
        preload="metadata"
        aria-label={media.alt}
        onError={onError}
      />
    );
  }
  return <Picture media={media} src={src} labels={labels} onError={onError} />;
}

function Picture({
  media,
  src,
  labels,
  onError,
}: {
  media: Extract<Media, { kind: "image" }>;
  src: string;
  labels: ReaderLabels;
  onError: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={styles.picture}
        style={shape(media)}
        aria-label={media.alt ? `${labels.openImage}: ${media.alt}` : labels.openImage}
        onClick={() => setOpen(true)}
      >
        <img
          src={src}
          alt={media.alt}
          width={media.width}
          height={media.height}
          loading="lazy"
          decoding="async"
          onError={onError}
        />
      </button>
      {open && <Viewer src={src} alt={media.alt} closeLabel={labels.close} onClose={() => setOpen(false)} />}
    </>
  );
}

function Viewer({
  src,
  alt,
  closeLabel,
  onClose,
}: {
  src: string;
  alt: string;
  closeLabel: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape and the button close it with the keyboard.
    <dialog
      ref={ref}
      className={styles.viewer}
      aria-label={alt || undefined}
      onClose={onClose}
      onClick={() => ref.current?.close()}
    >
      <img src={src} alt={alt} />
      <button type="button" className={styles.close} aria-label={closeLabel} title={closeLabel}>
        <X size={22} aria-hidden />
      </button>
    </dialog>
  );
}

/** Reserves the space of the picture before it arrives, without enlarging small ones. */
function shape(media: Media): CSSProperties {
  if (media.kind === "audio" || !media.width || !media.height) return {};
  return { "--width": media.width, "--height": media.height } as CSSProperties;
}
