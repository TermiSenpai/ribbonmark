import type { WorkDetail } from "@app/api-contract";
import {
  Button,
  IconButton,
  iconButtonClass,
  Notice,
  PhoneBar,
  StoryHeader,
  TabLinks,
  WorkHeader,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useParams, useRouterState } from "@tanstack/react-router";
import { BookmarkPlus, CircleCheck, Download, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { queries } from "../api.ts";
import {
  bylineOf,
  countsOf,
  coverOf,
  mediaTotal,
  progressOf,
  progressText,
  readAction,
  readingTime,
  stateTones,
  workMeta,
} from "../connectors/library.ts";
import { kindText, warningText } from "../i18n.ts";
import { ReadButton, useWorkActions, WorkMenu } from "../library/work-actions.tsx";
import { useDownload, useOnline } from "../offline/use-offline.ts";
import { Problem, problemCode } from "./problem.tsx";
import styles from "./work.module.css";

/** The work whose page is open, for each one of its tabs. */
export function useOpenWork(): WorkDetail {
  const { workId = "" } = useParams({ strict: false });
  return useQuery(queries.work(workId)).data!;
}

/** What is said of a work, whatever part of it is being looked at. The part goes under it. */
export function WorkScreen({ workId }: { workId: string }) {
  const { t } = useTranslation();
  const { data: work, error, refetch } = useQuery(queries.work(workId));
  const { save } = useWorkActions();
  const [showsCover, setShowsCover] = useState(false);
  const path = useRouterState({ select: (state) => state.location.pathname });
  if (error && !work) return <Problem code={problemCode(error)} onRetry={() => void refetch()} />;
  if (!work) return null;

  const action = readAction(work, t);
  const isSingle = work.chapterCount === 1;
  const byline = bylineOf(work, t);
  const age = work.ageRating && (/^\d+$/.test(work.ageRating) ? `+${work.ageRating}` : work.ageRating);
  const badges = [
    ...(work.state === "pending" ? [] : [{ label: t(`state.${work.state}`), tone: stateTones[work.state] }]),
    ...[kindText(t, work.kind), isSingle && t("work.single"), ...work.genres.slice(0, 3), age].flatMap(
      (label) => (label ? [{ label }] : []),
    ),
  ];
  const progress = progressOf(work, t);
  const tab = path.split("/")[3] || "contents";
  const params = { workId };
  const tabs = [
    {
      id: "contents",
      label: t(isSingle ? "work.page" : "work.contents"),
      link: <Link to="/works/$workId" params={params} activeOptions={{ exact: true }} resetScroll={false} />,
    },
    ...(mediaTotal(work.media) > 0 || tab === "album"
      ? [
          {
            id: "album",
            label: t("work.album"),
            link: <Link to="/works/$workId/album" params={params} resetScroll={false} />,
          },
        ]
      : []),
    {
      id: "notes",
      label: t("work.notes"),
      link: <Link to="/works/$workId/notes" params={params} resetScroll={false} />,
    },
    {
      id: "data",
      label: t("work.data"),
      link: <Link to="/works/$workId/data" params={params} resetScroll={false} />,
    },
  ];
  const header = {
    title: work.title,
    byline: byline || undefined,
    synopsis: work.synopsis,
    cover: {
      ...coverOf(work),
      alt: t("work.coverOf", { title: work.title }),
      ...(showsCover
        ? { sensitive: false }
        : { reveal: { label: t("work.showCover"), onReveal: () => setShowsCover(true) } }),
    },
    badges,
    warnings: { label: t("work.warnings"), items: work.contentWarnings },
    progress: progress && { ...progress, text: progressText(work, t) },
    actions: (
      <>
        {action && <ReadButton work={work} action={action} />}
        <DownloadButton work={work} />
        <span className={styles.tools}>
          <IconButton tone="filled" label={t("actions.save")} onClick={() => save([work])}>
            <BookmarkPlus size="1.25rem" aria-hidden />
          </IconButton>
          <WorkMenu work={work} className={iconButtonClass("filled")} />
        </span>
      </>
    ),
  };

  return (
    <div className={styles.work}>
      <PhoneBar back={{ label: t("nav.back"), link: <Link to="/library" /> }}>
        <IconButton label={t("actions.save")} onClick={() => save([work])}>
          <BookmarkPlus size="1.25rem" aria-hidden />
        </IconButton>
        <WorkMenu work={work} className={iconButtonClass()} />
      </PhoneBar>
      {!work.available && <Notice tone="warning">{t("work.folderMissing")}</Notice>}
      {isSingle ? (
        <StoryHeader
          {...header}
          language={work.language}
          excerpt={work.excerpt ? `«${work.excerpt}»` : undefined}
          counts={[{ kind: "time", label: readingTime(work, t) }, ...countsOf(work.media, t)]}
        />
      ) : (
        <WorkHeader {...header} meta={workMeta(work, t)} counts={countsOf(work.media, t)} />
      )}
      {work.warnings.length > 0 && (
        <Notice tone="warning">
          <strong>{t("work.authorNotes")}</strong>
          <ul className={styles.warnings}>
            {work.warnings.map((warning) => {
              const text = warningText(t, warning);
              return <li key={text}>{text}</li>;
            })}
          </ul>
        </Notice>
      )}
      <TabLinks label={t("work.tabs")} links={tabs.map((item) => ({ ...item, active: item.id === tab }))} />
      <Outlet />
    </div>
  );
}

const downloadIcons = { ready: CircleCheck, going: LoaderCircle, none: Download };

/** Whether the work is on this device, and what brings it. */
function DownloadButton({ work }: { work: WorkDetail }) {
  const { t } = useTranslation();
  const { download } = useWorkActions();
  const isOnline = useOnline();
  const kept = useDownload(work.id);
  const state = !kept ? "none" : kept.state === "ready" ? "ready" : "going";
  const Icon = downloadIcons[state];
  // Without connection there is nothing to bring.
  if (!kept && !isOnline) return null;
  const label = {
    none: t("downloads.action"),
    ready: t("downloads.saved"),
    going: t("downloads.count", { done: kept?.done, total: kept?.total }),
  }[state];
  return (
    <Button size="lg" onClick={() => download(work)}>
      <Icon size="1.125rem" aria-hidden />
      {label}
    </Button>
  );
}
