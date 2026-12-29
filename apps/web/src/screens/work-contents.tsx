import type { ChapterSummary, WorkDetail, WorkSummary } from "@app/api-contract";
import {
  AlbumGrid,
  Button,
  ChapterRows,
  ChipGroup,
  Counts,
  IconButton,
  iconButtonClass,
  Menu,
  MoreLink,
  Panel,
  TextField,
  WorkGrid,
  WorkRow,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowDownToLine,
  ArrowDownUp,
  Check,
  CheckCheck,
  EllipsisVertical,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { changes, download, downloads, queries, refreshWorks, usePreferences } from "../api.ts";
import { splitAlbum } from "../connectors/album.ts";
import { builtInLists, nextInSeries, sortWorks } from "../connectors/catalogue.ts";
import { chapterByNumber, chaptersAround } from "../connectors/chapters.ts";
import { countsOf, isUnread, mediaTotal, readingTime } from "../connectors/library.ts";
import { useAlbumTiles } from "../library/album-tiles.tsx";
import { useWorkActions } from "../library/work-actions.tsx";
import { chapterLink, workItem } from "../library/work-items.tsx";
import { useDownload, useOnline } from "../offline/use-offline.ts";
import styles from "./work.module.css";
import { useOpenWork } from "./work.tsx";
import { WorkOpinion } from "./work-opinion.tsx";

/** From here on, writing the number is quicker than looking for it. */
const LONG = 50;
const SHORT_SHOWN = 7;

export function WorkContents() {
  const work = useOpenWork();
  if (work.chapterCount === 1)
    return (
      <>
        <WorkOpinion work={work} />
        <ShortReads current={work} />
      </>
    );
  return (
    <div className={styles.split}>
      <Chapters work={work} />
      <aside className={styles.side}>
        <div className={styles.column}>
          <WorkOpinion work={work} />
          <AlbumPreview work={work} />
          <NextBook work={work} />
        </div>
      </aside>
    </div>
  );
}

function Chapters({ work }: { work: WorkDetail }) {
  const { t } = useTranslation();
  const { run } = useWorkActions();
  const [show, setShow] = useState<"all" | "unread">("all");
  const [isReversed, setReversed] = useState(false);
  const [isWhole, setWhole] = useState(false);
  const [goal, setGoal] = useState<{ id: string } | null>(null);
  const [number, setNumber] = useState("");
  const [missing, setMissing] = useState<string | null>(null);
  const { chapters } = work;
  const kept = useDownload(work.id);
  const isOnline = useOnline();
  const recent = useMemo(
    () => new Set(work.newChapters.filter(isUnread).map(({ id }) => id)),
    [work.newChapters],
  );

  // The chapter that was asked for by its number, once it is drawn.
  useEffect(() => {
    if (!goal) return;
    const row = document.getElementById(`chapter-${goal.id}`);
    row?.scrollIntoView({ block: "center" });
    row?.querySelector("a")?.focus({ preventScroll: true });
  }, [goal]);

  const wanted = show === "unread" ? chapters.filter(({ finished }) => !finished) : chapters;
  const around = isWhole ? wanted : chaptersAround(wanted, work.next?.id);
  const shown = isReversed ? around.toReversed() : around;
  const mark = (list: ChapterSummary[], finished: boolean) =>
    void run(
      () =>
        changes.markChapters(
          work.id,
          list.map(({ id }) => id),
          finished,
        ),
      refreshWorks,
    );
  /** As the rest of the work was downloaded, or as it is on the server. */
  const bring = (id: string) =>
    download(work, { pictures: "original", sounds: true, ...kept?.plan, chapterIds: [id] });
  const goTo = (event: FormEvent) => {
    event.preventDefault();
    const chapter = chapterByNumber(chapters, number);
    setMissing(chapter || !number.trim() ? null : number.trim());
    if (!chapter) return;
    setShow("all");
    setWhole(true);
    setGoal({ id: chapter.id });
  };

  return (
    <section className={styles.chapters}>
      <header className={styles.bar}>
        <h2>{t("work.chaptersTitle")}</h2>
        <div className={styles.chapterTools}>
          <ChipGroup
            hideLabel
            label={t("work.show")}
            options={[
              { value: "all", label: t("work.all") },
              { value: "unread", label: t("work.unread") },
            ]}
            value={show}
            onChange={setShow}
          />
          <IconButton
            label={t(isReversed ? "work.forward" : "work.reverse")}
            onClick={() => setReversed(!isReversed)}
          >
            <ArrowDownUp size="1.125rem" aria-hidden />
          </IconButton>
        </div>
      </header>
      {chapters.length > LONG && (
        <form className={styles.goTo} onSubmit={goTo}>
          <TextField
            label={t("work.goTo")}
            enterKeyHint="go"
            autoComplete="off"
            value={number}
            error={missing === null ? undefined : t("work.goToMissing", { number: missing })}
            onChange={setNumber}
          />
          <Button type="submit">{t("work.go")}</Button>
        </form>
      )}
      {shown.length === 0 && <p className={styles.muted}>{t("work.noUnread")}</p>}
      <ChapterRows
        rows={shown.map((chapter) => {
          const status = chapter.finished ? "read" : chapter.id === work.next?.id ? "current" : "unread";
          const place = chapters.indexOf(chapter);
          const isKept = kept?.chapterIds.has(chapter.id) ?? false;
          const isWanted = kept?.plan.chapterIds
            ? kept.plan.chapterIds.includes(chapter.id)
            : kept?.skipped.includes(chapter.id) === false;
          const canBring = downloads.isPossible && isOnline && !isWanted;
          return {
            id: chapter.id,
            number: chapter.number,
            title: chapter.title ?? t("work.chapter", { number: chapter.number }),
            detail: chapter.narrator ?? undefined,
            media: countsOf(chapter.media, t)
              .map(({ label }) => label)
              .join(", "),
            time: readingTime(chapter, t),
            status: status === "current" && !work.reading ? "unread" : status,
            statusLabel: t(
              status === "read"
                ? "work.finished"
                : status === "current" && work.reading
                  ? "work.currentStatus"
                  : "work.unreadStatus",
            ),
            newLabel: recent.has(chapter.id) ? t("work.new") : undefined,
            link: chapterLink(chapter.id),
            kept:
              isKept || (isWanted && kept?.state === "working")
                ? { isReady: isKept, label: t(isKept ? "downloads.saved" : "downloads.saving") }
                : undefined,
            action: canBring && (
              <IconButton
                label={t("downloads.chapter", { number: chapter.number })}
                onClick={() => bring(chapter.id)}
              >
                <ArrowDownToLine size="1.125rem" aria-hidden />
              </IconButton>
            ),
            menu: (
              <Menu
                label={t("work.chapterMenu", { number: chapter.number })}
                className={iconButtonClass()}
                items={[
                  chapter.finished
                    ? {
                        id: "unread",
                        label: t("work.markUnread"),
                        icon: <RotateCcw size="1.125rem" aria-hidden />,
                        onSelect: () => mark([chapter], false),
                      }
                    : {
                        id: "read",
                        label: t("work.markRead"),
                        icon: <Check size="1.125rem" aria-hidden />,
                        onSelect: () => mark([chapter], true),
                      },
                  ...(chapters.slice(0, place).some(({ finished }) => !finished)
                    ? [
                        {
                          id: "upTo",
                          label: t("work.markReadUpTo"),
                          icon: <CheckCheck size="1.125rem" aria-hidden />,
                          onSelect: () =>
                            mark(
                              chapters.slice(0, place + 1).filter(({ finished }) => !finished),
                              true,
                            ),
                        },
                      ]
                    : []),
                  ...(canBring
                    ? [
                        {
                          id: "download",
                          label: t("downloads.chapterAction"),
                          icon: <ArrowDownToLine size="1.125rem" aria-hidden />,
                          onSelect: () => bring(chapter.id),
                        },
                      ]
                    : []),
                  ...(isKept
                    ? [
                        {
                          id: "forget",
                          label: t("downloads.chapterRemove"),
                          icon: <Trash2 size="1.125rem" aria-hidden />,
                          onSelect: () => void downloads.removeChapters(work.id, [chapter.id]),
                        },
                      ]
                    : []),
                ]}
              >
                <EllipsisVertical size="1.25rem" aria-hidden />
              </Menu>
            ),
          };
        })}
      />
      {around.length < wanted.length && (
        <Button onClick={() => setWhole(true)}>{t("work.seeChapters", { count: wanted.length })}</Button>
      )}
    </section>
  );
}

function AlbumPreview({ work }: { work: WorkDetail }) {
  const { t } = useTranslation();
  const total = mediaTotal(work.media);
  const { data } = useQuery({ ...queries.album(work.id), enabled: total > 0 });
  const { preferences } = usePreferences();
  const { visuals } = splitAlbum(data ?? [], preferences.albumShowsAll ?? false);
  const { tiles, viewer } = useAlbumTiles(work, visuals);
  if (total === 0) return null;
  return (
    <Panel
      title={t("work.album")}
      action={
        <MoreLink link={<Link to="/works/$workId/album" params={{ workId: work.id }} resetScroll={false} />}>
          {t("work.seeMedia", { count: total })}
        </MoreLink>
      }
    >
      {tiles.length > 0 && <AlbumGrid compact tiles={tiles.slice(-2)} />}
      <Counts items={countsOf(work.media, t)} />
      {viewer}
    </Panel>
  );
}

function NextBook({ work }: { work: WorkSummary }) {
  const { t } = useTranslation();
  const { data: works } = useQuery(queries.works);
  const book = nextInSeries(work, works ?? []);
  if (!book) return null;
  const { id: _, stacked: __, ...item } = workItem(book, t);
  return (
    <Panel title={t("work.nextInSeries")}>
      <WorkRow {...item} />
    </Panel>
  );
}

/** A story of one chapter has no list of them: other short ones take its place. */
function ShortReads({ current }: { current: WorkDetail }) {
  const { t, i18n } = useTranslation();
  const { data: works } = useQuery(queries.works);
  const short = useMemo(
    () =>
      sortWorks(
        (works ?? []).filter(
          (work) =>
            work.id !== current.id && work.state !== "finished" && builtInLists.short(work, new Date()),
        ),
        "added",
        i18n.language,
      ),
    [works, current.id, i18n.language],
  );
  if (short.length === 0) return null;
  return (
    <Panel
      title={t("work.shortTitle")}
      action={
        short.length > SHORT_SHOWN && (
          <MoreLink link={<Link to="/lists/$listId" params={{ listId: "short" }} />}>
            {t("work.seeShort", { count: short.length })}
          </MoreLink>
        )
      }
    >
      <WorkGrid oneRow items={short.slice(0, SHORT_SHOWN).map((work) => workItem(work, t))} />
    </Panel>
  );
}
