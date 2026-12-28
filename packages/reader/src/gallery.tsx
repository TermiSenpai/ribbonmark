import type { Media } from "@app/content";
import styles from "./media-view.module.css";
import { MediaView, PictureButton } from "./media-view.tsx";
import { type Picture, pictureKey } from "./pictures.ts";
import { useReader } from "./reader-context.ts";

const TILES = 3;

/** A mosaic of the first pictures; the viewer has them all. With other media, one after another. */
export function Gallery({ blockId, items }: { blockId: string; items: Media[] }) {
  const { labels } = useReader();
  const pictures = items.filter((item): item is Picture => item.kind === "image");
  if (pictures.length < 2 || pictures.length < items.length) {
    return (
      <div className={styles.row}>
        {items.map((item, index) => {
          const key = pictureKey(blockId, index);
          return <MediaView key={key} media={item} pictureKey={key} />;
        })}
      </div>
    );
  }
  const keys = pictures.map((_, index) => pictureKey(blockId, index));
  const hidden = pictures.length - TILES;
  return (
    <div className={styles.mosaic} data-count={Math.min(TILES, pictures.length)}>
      {pictures.slice(0, TILES).map((picture, index) => {
        const hasMore = hidden > 0 && index === TILES - 1;
        const open = picture.alt ? `${labels.openImage}: ${picture.alt}` : labels.openImage;
        return (
          <PictureButton
            key={keys[index]}
            media={picture}
            pictures={hasMore ? keys.slice(index) : [keys[index]!]}
            label={hasMore ? `${labels.moreImages(hidden)}. ${open}` : open}
            className={styles.tile}
          >
            {hasMore && (
              <span className={styles.more} aria-hidden>
                +{hidden}
              </span>
            )}
          </PictureButton>
        );
      })}
    </div>
  );
}
