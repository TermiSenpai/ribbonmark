import type { WorkSummary } from "@app/api-contract";
import { formatTimeAgo } from "@app/i18n";
import { ButtonLink, ContinueList, cx, EmptyState, FeaturedWork, Panel, UpdateGrid, WorkGrid } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { LibraryBig } from "lucide-react";
import { useTranslation } from "react-i18next";
import { queries } from "../api.ts";
import {
  byRecentReading,
  coverOf,
  isUnread,
  progressOf,
  readAction,
  readingMeta,
  workMeta,
} from "../connectors/library.ts";
import { kindText } from "../i18n.ts";
import { Problem, problemCode } from "./problem.tsx";
import styles from "./screens.module.css";

export function HomeScreen() {
  const { t, i18n } = useTranslation();
  const { data, error, refetch } = useQuery(queries.works);
  if (error && !data) return <Problem code={problemCode(error)} onRetry={() => void refetch()} />;
  if (!data) return null;

  const works = byRecentReading(data);
  const [featured, ...others] = works;
  if (!featured) {
    return (
      <EmptyState
        icon={<LibraryBig size={40} aria-hidden />}
        title={t("home.emptyTitle")}
        text={t("home.emptyText")}
      />
    );
  }
  const started = works.filter((work) => work.reading);
  const updated = works
    .map((work) => ({ work, chapters: work.newChapters.filter(isUnread).slice(0, 2) }))
    .filter(({ chapters }) => chapters.length > 0);

  return (
    <div className={styles.home}>
      <div className={cx(styles.lead, started.length > 0 && styles.withSide)}>
        <Featured work={featured} />
        {started.length > 0 && (
          <Panel title={t("home.continue")}>
            <ContinueList
              items={started.slice(0, 4).map((work) => ({
                id: work.id,
                title: work.title,
                meta: readingMeta(work.reading!, i18n.language, t),
                progress: progressOf(work.reading!),
                progressLabel: t("work.progress"),
                cover: coverOf(work),
                link: <Link to="/read/$chapterId" params={{ chapterId: work.reading!.chapterId }} />,
              }))}
            />
          </Panel>
        )}
      </div>
      {updated.length > 0 && (
        <Panel title={t("home.newChapters")}>
          <UpdateGrid
            items={updated.map(({ work, chapters }) => ({
              id: work.id,
              title: work.title,
              kind: kindText(t, work.kind),
              cover: coverOf(work),
              link: <Link to="/works/$workId" params={{ workId: work.id }} />,
              chapters: chapters.map((chapter) => ({
                id: chapter.id,
                label: t("work.chapter", { number: chapter.number }),
                age: formatTimeAgo(new Date(chapter.addedAt), i18n.language, t),
                link: <Link to="/read/$chapterId" params={{ chapterId: chapter.id }} />,
              })),
            }))}
          />
        </Panel>
      )}
      {others.length > 0 && (
        <Panel title={t("home.library")}>
          <WorkGrid
            items={works.map((work) => ({
              id: work.id,
              title: work.title,
              meta: t("work.chapters", { count: work.chapterCount }),
              cover: coverOf(work),
              link: <Link to="/works/$workId" params={{ workId: work.id }} />,
            }))}
          />
        </Panel>
      )}
    </div>
  );
}

function Featured({ work }: { work: WorkSummary }) {
  const { t } = useTranslation();
  const { data: detail } = useQuery(queries.work(work.id));
  const action = detail && readAction(detail, t);
  const toWork = <Link to="/works/$workId" params={{ workId: work.id }} />;
  return (
    <FeaturedWork
      title={work.title}
      synopsis={work.synopsis}
      meta={workMeta(work, t)}
      cover={coverOf(work)}
      actions={
        // The first time goes through the front page, with the synopsis and the content warnings.
        !work.reading || !action ? (
          <ButtonLink variant="primary" size="lg" link={toWork}>
            {t("work.start")}
          </ButtonLink>
        ) : (
          <>
            <ButtonLink
              variant="primary"
              size="lg"
              link={<Link to="/read/$chapterId" params={{ chapterId: action.chapterId }} />}
            >
              {action.label}
            </ButtonLink>
            <ButtonLink variant="secondary" size="lg" link={toWork}>
              {t("work.details")}
            </ButtonLink>
          </>
        )
      }
    />
  );
}
