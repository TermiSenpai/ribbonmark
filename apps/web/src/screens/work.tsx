import { ButtonLink, ChapterList, Notice, TabLinks, WorkHeader } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { queries } from "../api.ts";
import { chapterMeta, chapterName, coverOf, isUnread, readAction, workMeta } from "../connectors/library.ts";
import { warningText } from "../i18n.ts";
import { NoteBrowser } from "./notes.tsx";
import { Problem, problemCode } from "./problem.tsx";
import styles from "./screens.module.css";

export function WorkScreen({ workId, tab = "contents" }: { workId: string; tab?: "contents" | "notes" }) {
  const { t } = useTranslation();
  const { data: work, error, refetch } = useQuery(queries.work(workId));
  if (error && !work) return <Problem code={problemCode(error)} onRetry={() => void refetch()} />;
  if (!work) return null;
  const action = readAction(work, t);
  const recent = new Set(work.newChapters.filter(isUnread).map((chapter) => chapter.id));

  return (
    <div className={styles.work}>
      {!work.available && <Notice tone="warning">{t("work.folderMissing")}</Notice>}
      <WorkHeader
        title={work.title}
        byline={work.authors.length > 0 ? t("work.by", { authors: work.authors.join(", ") }) : undefined}
        meta={workMeta(work, t)}
        synopsis={work.synopsis}
        cover={{ ...coverOf(work), alt: t("work.coverOf", { title: work.title }) }}
        warnings={{ label: t("work.warnings"), items: work.contentWarnings }}
        actions={
          action && (
            <ButtonLink
              variant="primary"
              size="lg"
              link={<Link to="/read/$chapterId" params={{ chapterId: action.chapterId }} />}
            >
              {action.label}
            </ButtonLink>
          )
        }
      />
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
      <TabLinks
        label={t("work.tabs")}
        links={[
          {
            id: "contents",
            label: t("work.contents"),
            active: tab === "contents",
            link: <Link to="/works/$workId" params={{ workId }} activeOptions={{ exact: true }} />,
          },
          {
            id: "notes",
            label: t("work.notes"),
            active: tab === "notes",
            link: <Link to="/works/$workId/notes" params={{ workId }} />,
          },
        ]}
      />
      {tab === "notes" ? (
        <NoteBrowser workId={workId} order="reading" />
      ) : (
        <div className={styles.chapters}>
          <ChapterList
            labels={{ finished: t("work.finished"), isNew: t("work.new"), progress: t("work.progress") }}
            items={work.chapters.map((chapter) => ({
              id: chapter.id,
              title: chapterName(chapter, t),
              meta: chapterMeta(chapter, t),
              progress: chapter.progress,
              finished: chapter.finished,
              isNew: recent.has(chapter.id),
              current: false,
              link: <Link to="/read/$chapterId" params={{ chapterId: chapter.id }} />,
            }))}
          />
        </div>
      )}
    </div>
  );
}
