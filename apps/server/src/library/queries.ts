import type { Chapter, ChapterSummary, Reading, WorkDetail, WorkSummary } from "@app/api-contract";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Db } from "../db/database.ts";
import { chapterRevisions, chapters, linkedFolders, readingPositions, works } from "../db/schema.ts";

type Row = {
  chapters: typeof chapters.$inferSelect;
  reading_positions: typeof readingPositions.$inferSelect | null;
};

export function listWorks(db: Db, userId: string): WorkSummary[] {
  return db
    .select()
    .from(works)
    .leftJoin(linkedFolders, eq(linkedFolders.workId, works.id))
    .orderBy(asc(works.createdAt))
    .all()
    .map((row) => summarize(row.works, row.linked_folders, visibleChapters(db, userId, row.works.id)));
}

export function getWork(db: Db, userId: string, workId: string): WorkDetail | null {
  const row = db
    .select()
    .from(works)
    .leftJoin(linkedFolders, eq(linkedFolders.workId, works.id))
    .where(eq(works.id, workId))
    .get();
  if (!row) return null;
  const rows = visibleChapters(db, userId, workId);
  return {
    ...summarize(row.works, row.linked_folders, rows),
    chapters: rows.map(summarizeChapter),
    warnings: [
      ...(row.linked_folders?.warnings ?? []),
      ...rows.flatMap(({ chapters: chapter }) => chapter.warnings),
    ],
  };
}

export function getChapter(db: Db, userId: string, chapterId: string): Chapter | null {
  const chapter = db.select().from(chapters).where(eq(chapters.id, chapterId)).get();
  if (!chapter) return null;
  const revision = db
    .select()
    .from(chapterRevisions)
    .where(and(eq(chapterRevisions.chapterId, chapterId), eq(chapterRevisions.revision, chapter.revision)))
    .get();
  if (!revision) return null;
  const siblings = visibleChapters(db, userId, chapter.workId);
  const index = siblings.findIndex((row) => row.chapters.id === chapterId);
  const position = siblings[index]?.reading_positions;
  return {
    id: chapter.id,
    workId: chapter.workId,
    number: chapter.number,
    title: chapter.title,
    revision: chapter.revision,
    words: chapter.words,
    document: revision.document,
    position: position
      ? {
          locator: position.locator,
          readAt: position.readAt.toISOString(),
          finished: position.finishedAt !== null,
        }
      : null,
    previousId: siblings[index - 1]?.chapters.id ?? null,
    nextId: index === -1 ? null : (siblings[index + 1]?.chapters.id ?? null),
  };
}

function visibleChapters(db: Db, userId: string, workId: string): Row[] {
  return db
    .select()
    .from(chapters)
    .leftJoin(
      readingPositions,
      and(eq(readingPositions.chapterId, chapters.id), eq(readingPositions.userId, userId)),
    )
    .where(and(eq(chapters.workId, workId), isNull(chapters.removedAt)))
    .orderBy(asc(chapters.sort), asc(chapters.sourceFile))
    .all();
}

function summarizeChapter({ chapters: chapter, reading_positions: position }: Row): ChapterSummary {
  return {
    id: chapter.id,
    number: chapter.number,
    title: chapter.title,
    narrator: chapter.narrator,
    words: chapter.words,
    addedAt: chapter.createdAt.toISOString(),
    progress: position?.locator.chapterProgress ?? 0,
    finished: position?.finishedAt != null,
  };
}

function summarize(
  work: typeof works.$inferSelect,
  folder: typeof linkedFolders.$inferSelect | null,
  rows: Row[],
): WorkSummary {
  const { createdAt, ...fields } = work;
  return {
    ...fields,
    words: rows.reduce((sum, row) => sum + row.chapters.words, 0),
    chapterCount: rows.length,
    addedAt: createdAt.toISOString(),
    available: folder?.available ?? true,
    reading: currentReading(rows),
    newChapters: rows
      .filter((row) => !row.chapters.initial)
      .map(summarizeChapter)
      .reverse(),
  };
}

function currentReading(rows: Row[]): Reading | null {
  let latest: { chapter: Row["chapters"]; position: NonNullable<Row["reading_positions"]> } | null = null;
  let read = 0;
  let total = 0;
  for (const { chapters: chapter, reading_positions: position } of rows) {
    total += chapter.words;
    if (!position) continue;
    read += chapter.words * (position.finishedAt ? 1 : position.locator.chapterProgress);
    if (!latest || position.readAt > latest.position.readAt) latest = { chapter, position };
  }
  if (!latest) return null;
  const { chapter, position } = latest;
  return {
    chapterId: chapter.id,
    chapterNumber: chapter.number,
    chapterTitle: chapter.title,
    chapterProgress: position.locator.chapterProgress,
    chapterFinished: position.finishedAt !== null,
    workProgress: total === 0 ? 0 : read / total,
    readAt: position.readAt.toISOString(),
  };
}
