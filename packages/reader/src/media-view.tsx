import type { Media } from "@app/content";
import { Pause, Play } from "lucide-react";
import { type CSSProperties, type ReactNode, useRef, useState } from "react";
import styles from "./media-view.module.css";
import { PICTURES, type Picture } from "./pictures.ts";
import { AudioPlayer, VideoPlayer } from "./players.tsx";
import { useAnimation, useInView, useReader } from "./reader-context.ts";

/** An image, animation, video or sound with its caption. */
export function MediaView({ media, pictureKey = "" }: { media: Media; pictureKey?: string }) {
  const { labels, choices } = useReader();
  const [failed, setFailed] = useState(false);
  const fail = () => setFailed(true);
  return (
    <figure className={styles.figure} data-kind={media.kind}>
      {failed ? (
        <Failure media={media} onRetry={() => setFailed(false)} />
      ) : media.kind === "video" ? (
        <VideoPlayer media={media} onError={fail} />
      ) : media.kind === "audio" ? (
        <AudioPlayer media={media} onError={fail} />
      ) : media.animated && !choices?.opensAnimations ? (
        <Animation media={media} pictureKey={pictureKey} onError={fail} />
      ) : (
        <PictureButton
          media={media}
          label={media.alt ? `${labels.openImage}: ${media.alt}` : labels.openImage}
          pictures={[pictureKey]}
          className={styles.picture}
          style={shape(media)}
          onError={fail}
        />
      )}
      {(media.caption || media.credit) && (
        <figcaption>
          {media.caption}
          {media.credit && <span> {media.credit}</span>}
        </figcaption>
      )}
    </figure>
  );
}

/** Opens the viewer in the first of its pictures. */
export function PictureButton({
  media,
  label,
  pictures,
  onError,
  children,
  ...look
}: {
  media: Picture;
  label: string;
  pictures: string[];
  onError?: () => void;
  className?: string | undefined;
  style?: CSSProperties;
  children?: ReactNode;
}) {
  const { assetUrl, stillUrl, pictureUrl = assetUrl, openPicture } = useReader();
  return (
    <button
      type="button"
      {...look}
      {...{ [PICTURES]: pictures.join(" ") }}
      aria-label={label}
      onClick={(event) => openPicture(pictures[0]!, event.currentTarget)}
    >
      <img
        src={media.animated ? stillUrl(media.src) : pictureUrl(media.src)}
        alt={media.alt}
        width={media.width}
        height={media.height}
        loading="lazy"
        decoding="async"
        onError={onError}
      />
      {children}
    </button>
  );
}

function Animation({
  media,
  pictureKey,
  onError,
}: {
  media: Picture;
  pictureKey: string;
  onError: () => void;
}) {
  const { labels, assetUrl, stillUrl } = useReader();
  const ref = useRef<HTMLButtonElement>(null);
  const isVisible = useInView(ref);
  const { moving, toggle } = useAnimation();
  const Icon = moving ? Pause : Play;
  const action = moving ? labels.pauseAnimation : labels.playAnimation;
  return (
    <button
      ref={ref}
      type="button"
      className={styles.picture}
      style={shape(media)}
      {...{ [PICTURES]: pictureKey }}
      data-animated
      aria-label={media.alt ? `${action}: ${media.alt}` : action}
      onClick={toggle}
    >
      <img
        src={moving && isVisible ? assetUrl(media.src) : stillUrl(media.src)}
        alt={media.alt}
        width={media.width}
        height={media.height}
        decoding="async"
        onError={onError}
      />
      <span className={styles.motion} aria-hidden>
        <Icon size="1.125rem" />
      </span>
    </button>
  );
}

function Failure({ media, onRetry }: { media: Media; onRetry: () => void }) {
  const { labels, assetUrl } = useReader();
  return (
    <div className={styles.failed} style={shape(media)} data-kind={media.kind}>
      <p>{labels.mediaFailed}</p>
      {media.alt && <p>{media.alt}</p>}
      <div className={styles.actions}>
        <button type="button" onClick={onRetry}>
          {labels.retry}
        </button>
        {/* The browser may not know the format, but another program of the reader can. */}
        {media.kind !== "image" && (
          <a href={assetUrl(media.src)} download={media.alt}>
            {labels.download}
          </a>
        )}
      </div>
    </div>
  );
}

/** Reserves the space of the picture before it arrives, without enlarging small ones. */
export function shape(media: Media): CSSProperties {
  if (media.kind === "audio" || !media.width || !media.height) return {};
  return { "--width": media.width, "--height": media.height } as CSSProperties;
}
