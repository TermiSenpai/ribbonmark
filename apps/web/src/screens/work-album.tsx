import { assetUrl, stillUrl } from "@app/api-contract";
import { MediaSurface, MediaView } from "@app/reader";
import { AlbumGrid, Button, ChipGroup, EmptyState, HiddenNotice, Panel, SwitchRow } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Images } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { queries, usePreferences } from "../api.ts";
import { splitAlbum } from "../connectors/album.ts";
import { useAlbumTiles } from "../library/album-tiles.tsx";
import { useReaderLabels } from "../reading/use-reader-labels.ts";
import { Problem, problemCode } from "./problem.tsx";
import styles from "./work.module.css";
import { useOpenWork } from "./work.tsx";

const kinds = ["all", "images", "videos", "audios"] as const;
type Kind = (typeof kinds)[number];

/** Everything a work has besides its text, in reading order. */
export function WorkAlbum() {
  const { t } = useTranslation();
  const work = useOpenWork();
  const { data, error, refetch } = useQuery(queries.album(work.id));
  const { preferences, change } = usePreferences();
  const labels = useReaderLabels();
  const [chosen, setKind] = useState<Kind>("all");
  const showsAll = preferences.albumShowsAll ?? false;
  const { visuals, sounds, hidden } = splitAlbum(data ?? [], showsAll);
  const has: Record<Kind, boolean> = {
    all: true,
    images: visuals.some(({ kind }) => kind !== "video"),
    videos: visuals.some(({ kind }) => kind === "video"),
    audios: sounds.length > 0,
  };
  const offered = kinds.filter((kind) => has[kind]);
  const kind = has[chosen] ? chosen : "all";
  const { tiles, viewer } = useAlbumTiles(
    work,
    visuals.filter((item) => kind === "all" || (kind === "videos") === (item.kind === "video")),
  );
  if (error && !data) return <Problem code={problemCode(error)} onRetry={() => void refetch()} />;
  if (!data) return null;
  if (data.length === 0)
    return (
      <EmptyState
        icon={<Images size="2rem" aria-hidden />}
        title={t("album.empty")}
        text={t("album.emptyText")}
      />
    );
  const hasUnread = data.some(({ reached }) => !reached);

  return (
    <div className={styles.album}>
      {(offered.length > 2 || hasUnread) && (
        <div className={styles.bar}>
          {offered.length > 2 ? (
            <ChipGroup
              hideLabel
              label={t("album.kinds")}
              options={offered.map((value) => ({ value, label: t(`album.${value}`) }))}
              value={kind}
              onChange={setKind}
            />
          ) : (
            <span />
          )}
          {hasUnread && (
            <SwitchRow
              label={t("album.hide")}
              checked={!showsAll}
              onChange={(isHiding) => change({ albumShowsAll: !isHiding })}
            />
          )}
        </div>
      )}
      {kind !== "audios" && tiles.length > 0 && <AlbumGrid tiles={tiles} />}
      {(kind === "all" || kind === "audios") && sounds.length > 0 && (
        <Panel title={t("album.audios")}>
          <MediaSurface className={styles.sounds} labels={labels} assetUrl={assetUrl} stillUrl={stillUrl}>
            {sounds.map((item, index) => (
              <MediaView
                key={`${item.chapterId}/${item.blockId}/${index}`}
                media={{
                  kind: "audio",
                  src: item.assetId,
                  alt: item.title || t("album.audio", { number: item.chapterNumber }),
                }}
              />
            ))}
          </MediaSurface>
        </Panel>
      )}
      {hidden > 0 && (
        <HiddenNotice
          title={t("album.hiddenTitle", { count: hidden })}
          text={t("album.hiddenText")}
          action={
            <Button variant="ghost" onClick={() => change({ albumShowsAll: true })}>
              {t("album.showAnyway")}
            </Button>
          }
        />
      )}
      {viewer}
    </div>
  );
}
