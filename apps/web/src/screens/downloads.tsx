import {
  Banner,
  Button,
  ButtonLink,
  Dialog,
  EmptyState,
  IconButton,
  ListRows,
  Notice,
  PageHeader,
  UsageBar,
  WorkRows,
} from "@app/ui";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CheckCheck, Download as DownloadIcon, MonitorDown, Pause, Play, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { downloads, queries } from "../api.ts";
import { downloadLine, type SpacePart, shareOfSpace } from "../connectors/downloads.ts";
import { sizeText } from "../connectors/files.ts";
import { coverOf } from "../connectors/library.ts";
import { workLink } from "../library/work-items.tsx";
import type { Download } from "../offline/downloads.ts";
import { useInstall } from "../offline/install.ts";
import { useFreeSpace } from "../offline/space.ts";
import { useDownloads, useOnline } from "../offline/use-offline.ts";
import styles from "./screens.module.css";

const tones = { sounds: "accent", pictures: "progress", text: "success" } as const;
const partNames: Record<SpacePart, "downloads.sounds" | "downloads.pictures" | "downloads.texts"> = {
  sounds: "downloads.sounds",
  pictures: "downloads.pictures",
  text: "downloads.texts",
};

/** What can be read on this device without connection. */
export function DownloadsScreen() {
  const { t, i18n } = useTranslation();
  const list = useDownloads();
  const isOnline = useOnline();
  const { data: works } = useQuery(queries.works);
  const details = useQueries({ queries: list.map(({ workId }) => queries.work(workId)) });
  const { how, ask } = useInstall();
  const [removing, setRemoving] = useState<Download | null>(null);
  const [isMakingRoom, setMakingRoom] = useState(false);
  const free = useFreeSpace(list.length);
  const { used, parts } = shareOfSpace(list, free);
  const size = (bytes: number) => sizeText(bytes, i18n.language);

  const read = list.flatMap(({ workId, chapterIds }, index) => {
    const ids = (details[index]?.data?.chapters ?? [])
      .filter(({ id, finished }) => finished && chapterIds.has(id))
      .map(({ id }) => id);
    return ids.length > 0 ? [{ workId, ids }] : [];
  });
  const readCount = read.reduce((total, { ids }) => total + ids.length, 0);

  return (
    <div className={styles.page}>
      <PageHeader
        title={t("downloads.title")}
        text={t("downloads.text")}
        back={{ label: t("nav.back"), link: <Link to="/more" /> }}
        actions={
          list.length > 0 && (
            <Button iconOnPhone onClick={() => setMakingRoom(true)}>
              <Trash2 size="1.125rem" aria-hidden />
              <span>{t("downloads.makeRoom")}</span>
            </Button>
          )
        }
      />
      {!downloads.isPossible && <Notice tone="warning">{t("downloads.insecure")}</Notice>}
      {downloads.isPossible && how && (
        <Banner
          icon={<MonitorDown size="1.25rem" aria-hidden />}
          action={how === "ask" && <Button onClick={ask}>{t("downloads.installAction")}</Button>}
        >
          {t("downloads.install")} {how === "byHand" && t("downloads.installIos")}
        </Banner>
      )}
      {list.length === 0 ? (
        <EmptyState
          icon={<DownloadIcon size="2rem" aria-hidden />}
          title={t("downloads.nothing")}
          text={t("downloads.nothingText")}
          action={
            <ButtonLink variant="secondary" link={<Link to="/library" />}>
              {t("downloads.goToLibrary")}
            </ButtonLink>
          }
        />
      ) : (
        <>
          <UsageBar
            title={t("downloads.used", { size: size(used) })}
            {...(free !== null && { aside: t("downloads.free", { size: size(free) }) })}
            parts={parts.map(({ id, bytes, share }) => ({
              id,
              share,
              tone: tones[id],
              label: t("downloads.part", { name: t(partNames[id]), size: size(bytes) }),
            }))}
          />
          <WorkRows
            items={list.map((download, index) => {
              const { workId, title, state, done, total, bytes } = download;
              const work = works?.find(({ id }) => id === workId) ?? details[index]?.data;
              const line = downloadLine(download, details[index]?.data?.chapters, isOnline, t);
              const taken = size(bytes.text + bytes.pictures + bytes.sounds);
              const isGoing = state === "working" || state === "waiting";
              return {
                id: workId,
                title,
                meta: line,
                note: { content: taken, short: t("downloads.part", { name: line, size: taken }) },
                cover: coverOf(work ?? { title, authors: [], coverAssetId: null }),
                link: workLink({ id: workId }),
                progress:
                  state !== "ready" && total > 0
                    ? { value: done / total, label: t("downloads.progress", { title }) }
                    : undefined,
                aside: (
                  <>
                    {isGoing && (
                      <IconButton
                        label={t("downloads.pause", { title })}
                        onClick={() => void downloads.pause(workId)}
                      >
                        <Pause size="1.25rem" aria-hidden />
                      </IconButton>
                    )}
                    {(state === "paused" || state === "full") && (
                      <IconButton
                        label={t("downloads.resume", { title })}
                        onClick={() => void downloads.resume(workId)}
                      >
                        <Play size="1.25rem" aria-hidden />
                      </IconButton>
                    )}
                    <IconButton
                      label={t("downloads.remove", { title })}
                      onClick={() => setRemoving(download)}
                    >
                      <Trash2 size="1.25rem" aria-hidden />
                    </IconButton>
                  </>
                ),
              };
            })}
          />
        </>
      )}
      {removing && (
        <Dialog
          title={t("downloads.removeTitle", { title: removing.title })}
          text={t("downloads.removeText")}
          onClose={() => setRemoving(null)}
          actions={
            <>
              <Button variant="ghost" onClick={() => setRemoving(null)}>
                {t("actions.cancel")}
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setRemoving(null);
                  void downloads.remove(removing.workId);
                }}
              >
                {t("downloads.removeAction")}
              </Button>
            </>
          }
        />
      )}
      {isMakingRoom && (
        <Dialog
          title={t("downloads.makeRoom")}
          text={t("downloads.makeRoomText")}
          onClose={() => setMakingRoom(false)}
          actions={
            <Button variant="ghost" onClick={() => setMakingRoom(false)}>
              {t("actions.cancel")}
            </Button>
          }
        >
          <ListRows
            rows={[
              ...(readCount > 0
                ? [
                    {
                      id: "read",
                      icon: <CheckCheck size="1.25rem" aria-hidden />,
                      title: t("downloads.readChapters"),
                      detail: t("downloads.readCount", { count: readCount }),
                      onSelect: () => {
                        setMakingRoom(false);
                        for (const { workId, ids } of read) void downloads.removeChapters(workId, ids);
                      },
                    },
                  ]
                : []),
              {
                id: "all",
                icon: <Trash2 size="1.25rem" aria-hidden />,
                title: t("downloads.everything"),
                detail: size(used),
                onSelect: () => {
                  setMakingRoom(false);
                  for (const { workId } of list) void downloads.remove(workId);
                },
              },
            ]}
          />
        </Dialog>
      )}
    </div>
  );
}
