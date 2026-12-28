import { type AlbumItem, assetUrl, sizedUrl, stillUrl, type WorkSummary } from "@app/api-contract";
import { allBlocks, type Media } from "@app/content";
import { MediaSurface, MediaView, type Picture, PictureViewer } from "@app/reader";
import { type AlbumTile, Button, ButtonLink, Dialog } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { queries } from "../api.ts";
import { useReaderLabels } from "../reading/use-reader-labels.ts";
import styles from "./album-tiles.module.css";

const keyOf = (item: AlbumItem) => `${item.chapterId}/${item.blockId}/${item.assetId}`;

/** Pictures and videos of a work as tiles, and what opens with each one. */
export function useAlbumTiles(
  work: WorkSummary,
  items: readonly AlbumItem[],
): { tiles: AlbumTile[]; viewer: ReactNode } {
  const { t } = useTranslation();
  const labels = useReaderLabels();
  const [opened, setOpened] = useState<AlbumItem | null>(null);
  const [uncovered, setUncovered] = useState<ReadonlySet<string>>(new Set());
  const isHidden = (item: AlbumItem) => item.spoiler && !uncovered.has(keyOf(item));

  const tiles = items.map((item): AlbumTile => {
    const place = { number: item.chapterNumber };
    const kind = item.kind === "audio" ? "image" : item.kind;
    const picture = kind === "video" ? item.posterId : item.assetId;
    return {
      id: keyOf(item),
      kind,
      name: item.title || t(`album.${kind}`, place),
      caption: item.title
        ? t("album.titled", { ...place, title: item.title.replace(/\.$/, "") })
        : t("work.chapterShort", place),
      src: picture ? sizedUrl(picture, 640) : undefined,
      hidden: isHidden(item) ? t("album.spoiler") : undefined,
      onOpen: () => {
        if (isHidden(item)) setUncovered(new Set(uncovered).add(keyOf(item)));
        else setOpened(item);
      },
    };
  });
  const pictures = items.filter((item) => item.kind !== "video" && !isHidden(item));
  const close = () => setOpened(null);
  const viewer = opened && (
    <MediaSurface labels={labels} assetUrl={assetUrl} stillUrl={stillUrl}>
      {opened.kind === "video" ? (
        <VideoDialog item={opened} onClose={close} />
      ) : (
        <PictureViewer
          title={work.title}
          pictures={pictures.map((item) => pictureOf(item, t("album.place", { number: item.chapterNumber })))}
          start={Math.max(0, pictures.indexOf(opened))}
          onClose={close}
        />
      )}
    </MediaSurface>
  );
  return { tiles, viewer };
}

const pictureOf = (item: AlbumItem, place: string): Picture => ({
  kind: "image",
  src: item.assetId,
  alt: item.title,
  caption: item.title,
  credit: place[0]!.toLocaleUpperCase() + place.slice(1),
  animated: item.kind === "animation",
  ...(item.width && item.height && { width: item.width, height: item.height }),
});

/** The video as it is in its chapter, with its subtitles and its author. */
function VideoDialog({ item, onClose }: { item: AlbumItem; onClose: () => void }) {
  const { t } = useTranslation();
  const { data: chapter, isError } = useQuery(queries.chapter(item.chapterId));
  const found =
    chapter &&
    allBlocks(chapter.document)
      .flatMap((block) =>
        block.type === "media" ? [block.media] : block.type === "gallery" ? block.items : [],
      )
      .find((media) => media.src === item.assetId);
  const plain: Media = {
    kind: "video",
    src: item.assetId,
    alt: item.title,
    ...(item.posterId && { poster: item.posterId }),
    ...(item.width && item.height && { width: item.width, height: item.height }),
  };
  // Its caption is already the title of the dialog.
  const { caption: _, ...media } = found ?? plain;
  return (
    <Dialog
      wide
      title={item.title || t("album.video", { number: item.chapterNumber })}
      onClose={onClose}
      actions={
        <>
          <ButtonLink
            variant="ghost"
            link={
              <Link
                to="/read/$chapterId"
                params={{ chapterId: item.chapterId }}
                search={{ block: item.blockId }}
              />
            }
          >
            {t("album.goToChapter")}
          </ButtonLink>
          <Button onClick={onClose}>{t("actions.close")}</Button>
        </>
      }
    >
      <div className={styles.video}>{(chapter || isError) && <MediaView media={media} />}</div>
    </Dialog>
  );
}
