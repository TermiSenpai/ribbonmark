import type { WorkSummary } from "@app/api-contract";
import { formatTimeAgo } from "@app/i18n";
import type { UpdateItem, WorkItem } from "@app/ui";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import type { ShelfEntry, Update } from "../connectors/catalogue.ts";
import { coverOf, progressOf, workLine } from "../connectors/library.ts";
import { kindText } from "../i18n.ts";

export const workLink = (work: Pick<WorkSummary, "id">) => (
  <Link to="/works/$workId" params={{ workId: work.id }} />
);
export const chapterLink = (chapterId: string) => <Link to="/read/$chapterId" params={{ chapterId }} />;

export const workItem = (work: WorkSummary, t: TFunction): WorkItem => ({
  id: work.id,
  title: work.title,
  meta: workLine(work, t),
  cover: coverOf(work),
  link: workLink(work),
  progress: progressOf(work, t),
});

export function shelfItem(entry: ShelfEntry, t: TFunction): WorkItem {
  if (entry.type === "work") return workItem(entry.work, t);
  return {
    id: `series:${entry.name}`,
    title: entry.name,
    meta: t("library.series", { count: entry.works.length }),
    cover: coverOf(entry.works[0]!),
    link: <Link to="/series/$name" params={{ name: entry.name }} />,
    stacked: true,
  };
}

const SHOWN_CHAPTERS = 2;

export const updateItem = (
  { work, chapters, isNew }: Update,
  language: string,
  t: TFunction,
): UpdateItem => ({
  id: work.id,
  title: work.title,
  kind: kindText(t, work.kind),
  cover: coverOf(work),
  link: workLink(work),
  isSeen: !isNew,
  chapters: chapters.slice(0, SHOWN_CHAPTERS).map((chapter) => ({
    id: chapter.id,
    label: t("work.chapter", { number: chapter.number }),
    shortLabel: t("work.chapterShort", { number: chapter.number }),
    age: formatTimeAgo(new Date(chapter.addedAt), language, t),
    link: chapterLink(chapter.id),
  })),
});
