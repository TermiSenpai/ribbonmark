import type { ReaderLabels } from "@app/reader";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

/** Every text the reader shows by itself. */
export function useReaderLabels(): ReaderLabels {
  const { t } = useTranslation();
  return useMemo(
    () => ({
      unsupported: t("content.unsupported"),
      mediaFailed: t("content.mediaFailed"),
      retry: t("content.retry"),
      download: t("content.download"),
      openImage: t("content.openImage"),
      moreImages: (count) => t("content.moreImages", { count }),
      playAnimation: t("content.playAnimation"),
      pauseAnimation: t("content.pauseAnimation"),
      close: t("reader.close"),
      footnotes: t("content.footnotes"),
      backToText: t("content.backToText"),
      footnote: (number) => t("content.footnote", { number }),
      seeNote: t("notes.see"),
      bookmark: t("notes.bookmark"),
      page: (number) => t("reader.pageNumber", { number }),
      callout: {
        letter: t("content.letter"),
        chat: t("content.chat"),
        system: t("content.system"),
        "author-note": t("content.author-note"),
        spoiler: t("content.showSpoiler"),
        details: t("content.details"),
      },
      player: {
        play: t("player.play"),
        pause: t("player.pause"),
        mute: t("player.mute"),
        unmute: t("player.unmute"),
        position: t("player.position"),
        speed: (rate) => t("player.speed", { rate }),
        captions: t("player.captions"),
        pictureInPicture: t("player.pictureInPicture"),
        fullscreen: t("reader.fullscreen"),
        exitFullscreen: t("reader.exitFullscreen"),
      },
      viewer: {
        previous: t("viewer.previous"),
        next: t("viewer.next"),
        zoomIn: t("viewer.zoomIn"),
        zoomOut: t("viewer.zoomOut"),
        count: (number, total) => t("viewer.count", { number, total }),
      },
    }),
    [t],
  );
}
