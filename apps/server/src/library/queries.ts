import type {
  AlbumItem,
  Chapter,
  ChapterSize,
  ChapterSummary,
  MediaCounts,
  Reading,
  WorkDetail,
  WorkState,
  WorkSummary,
} from "@app/api-contract";
import { effortOf, WORDS_PER_PAGE } from "@app/content";
import { and, asc, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { type Viewer, visible } from "../accounts/access.ts";
import type { Db } from "../db/database.ts";
import {
  chapterMedia,
  chapterRevisions,
  chapters,
  linkedFolders,
  pastReadings,
  readingPositions,
  readingResets,
  reviews,
  sourceFiles,
  workStates,
  works,
} from "../db/schema.ts";
import { NEVER_OPENED } from "../organization.ts";

/** Enough to tell what is new without sending the whole index of every work. */
const MAX_NEW_CHAPTERS = 10;
const EXCERPT_LENGTH = 400;

const noMedia = (): MediaCounts => ({ images: 0, animations: 0, videos: 0, audios: 0 });
const mediaField = { image: "images", animation: "animations", video: "videos", audio: "audios" } as const;

/** Counts from rows of one kind each. */
function countMedia(rows: { owner: string; kind: AlbumItem["kind"]; count: number }[]) {
  const result = new Map<string, MediaCounts>();
  for (const { owner, kind, count } of rows) {
    const counts = result.get(owner) ?? noMedia();
    counts[mediaField[kind]] += count;
    result.set(owner, counts);
  }
  return result;
}

type Totals = {
  workId: string;
  chapterCount: number;
  words: number;
  pages: number;
  read: number;
  finished: number;
};
type Latest = {
  workId: string;
  id: string;
  number: string;
  title: string | null;
  progress: number;
  finishedAt: number | null;
  readAt: number;
};
type ChapterRow = {
  workId: string;
  id: string;
  number: string;
  title: string | null;
  narrator: string | null;
  words: number;
  pages: number;
  initial: number;
  createdAt: number;
  progress: number | null;
  finishedAt: number | null;
};

/** Pages take their time too, or a comic would never move forward. */
const effort = sql`(c.words + c.pages * ${sql.raw(String(WORDS_PER_PAGE))})`;
const progressOf = sql`json_extract(p.locator, '$.chapterProgress')`;

/** Every work, or only one. It is read in a few passes: a library may have thousands. */
function summaries(db: Db, viewer: Viewer, workId?: string): WorkSummary[] {
  const userId = viewer.id;
  const ofWork = workId === undefined ? sql`` : sql`and c.work_id = ${workId}`;
  const positions = sql`left join reading_positions p on p.chapter_id = c.id and p.user_id = ${userId}`;
  const byWork = <T extends { workId: string }>(rows: T[]) => new Map(rows.map((row) => [row.workId, row]));

  const totals = byWork(
    db.all<Totals>(sql`
      select c.work_id as workId, count(*) as chapterCount, sum(c.words) as words, sum(c.pages) as pages,
        sum(${effort} * case when p.finished_at is not null then 1 else ifnull(${progressOf}, 0) end) as read,
        count(p.finished_at) as finished
      from chapters c ${positions}
      where c.removed_at is null and c.revision > 0 ${ofWork} group by c.work_id`),
  );
  const latest = byWork(
    db.all<Latest>(sql`
      select * from (
        select c.work_id as workId, c.id, c.number, c.title, ${progressOf} as progress,
          p.finished_at as finishedAt, p.read_at as readAt,
          row_number() over (partition by c.work_id order by p.read_at desc, c.sort desc) as place
        from reading_positions p join chapters c on c.id = p.chapter_id
        where p.user_id = ${userId} and c.removed_at is null and c.revision > 0 ${ofWork}
      ) where place = 1`),
  );
  const next = byWork(
    db.all<{ workId: string; id: string; number: string }>(sql`
      with last as (
        select work_id, sort, max(read_at) from (
          select c.work_id, c.sort, p.read_at from reading_positions p join chapters c on c.id = p.chapter_id
          where p.user_id = ${userId} and c.removed_at is null ${ofWork} order by c.sort desc
        ) group by work_id
      )
      select workId, id, number from (
        select c.work_id as workId, c.id, c.number,
          row_number() over (partition by c.work_id order by c.sort < ifnull(l.sort, 0), c.sort) as place
        from chapters c ${positions} left join last l on l.work_id = c.work_id
        where c.removed_at is null and c.revision > 0 and p.finished_at is null ${ofWork}
      ) where place = 1`),
  );
  const recent = Map.groupBy(
    db.all<ChapterRow>(sql`
      select * from (
        select c.work_id as workId, c.id, c.number, c.title, c.narrator, c.words, c.pages, c.initial,
          c.created_at as createdAt, null as progress, null as finishedAt,
          row_number() over (partition by c.work_id order by c.sort desc) as place
        from chapters c ${positions}
        where c.initial = 0 and c.removed_at is null and c.revision > 0 and p.chapter_id is null ${ofWork}
      ) where place <= ${MAX_NEW_CHAPTERS} order by place`),
    (row) => row.workId,
  );
  const media = countMedia(
    db.all(sql`
      select c.work_id as owner, m.kind, count(*) as count
      from chapter_media m join chapters c on c.id = m.chapter_id
      where c.removed_at is null ${ofWork} group by c.work_id, m.kind`),
  );

  return (
    db
      .select()
      .from(works)
      .leftJoin(linkedFolders, eq(linkedFolders.workId, works.id))
      .leftJoin(workStates, and(eq(workStates.workId, works.id), eq(workStates.userId, userId)))
      .leftJoin(reviews, and(eq(reviews.workId, works.id), eq(reviews.userId, userId)))
      .where(and(isNull(works.removedAt), workId === undefined ? visible(viewer) : eq(works.id, workId)))
      .orderBy(asc(works.createdAt), asc(works.id))
      .all()
      // One that is being written here, and has nothing published yet.
      .filter(({ works: { id }, linked_folders: folder }) => folder !== null || totals.has(id))
      .map((row) => {
        const { linked_folders: folder, work_states: chosen } = row;
        const { createdAt, removedAt: _, ...work } = row.works;
        const total = totals.get(work.id);
        const last = latest.get(work.id);
        const reading = last && total ? currentReading(last, total) : null;
        const toRead = next.get(work.id);
        return {
          ...work,
          words: total?.words ?? 0,
          pages: total?.pages ?? 0,
          chapterCount: total?.chapterCount ?? 0,
          addedAt: createdAt.toISOString(),
          available: folder?.available ?? true,
          written: folder === null,
          state: stateOf(reading, total, chosen),
          reading,
          next: toRead ? { id: toRead.id, number: toRead.number } : null,
          media: media.get(work.id) ?? noMedia(),
          rating: row.reviews?.rating ?? null,
          newChapters: (recent.get(work.id) ?? []).map((row) => summarizeChapter(row, noMedia())),
        };
      })
  );
}

/** All the ones that somebody can see. */
export const listWorks = (db: Db, viewer: Viewer): WorkSummary[] => summaries(db, viewer);

export function getWork(db: Db, viewer: Viewer, workId: string): WorkDetail | null {
  const userId = viewer.id;
  const [summary] = summaries(db, viewer, workId);
  if (!summary) return null;
  const rows = db.all<ChapterRow & { warnings: string }>(sql`
    select c.work_id as workId, c.id, c.number, c.title, c.narrator, c.words, c.pages, c.initial, c.warnings,
      c.created_at as createdAt, ${progressOf} as progress, p.finished_at as finishedAt
    from chapters c left join reading_positions p on p.chapter_id = c.id and p.user_id = ${userId}
    where c.work_id = ${workId} and c.removed_at is null and c.revision > 0 order by c.sort, c.source_file`);
  const media = countMedia(
    db.all(sql`
      select m.chapter_id as owner, m.kind, count(*) as count
      from chapter_media m join chapters c on c.id = m.chapter_id
      where c.work_id = ${workId} group by m.chapter_id, m.kind`),
  );
  const folder = db.select().from(linkedFolders).where(eq(linkedFolders.workId, workId)).get();
  const review = db
    .select({ rating: reviews.rating, text: reviews.text })
    .from(reviews)
    .where(and(eq(reviews.userId, userId), eq(reviews.workId, workId)))
    .get();
  const readings = db
    .select()
    .from(pastReadings)
    .where(and(eq(pastReadings.userId, userId), eq(pastReadings.workId, workId)))
    .orderBy(desc(pastReadings.endedAt))
    .all();
  return {
    ...summary,
    chapters: rows.map((row) => summarizeChapter(row, media.get(row.id) ?? noMedia())),
    warnings: [...(folder?.warnings ?? []), ...rows.flatMap((row) => JSON.parse(row.warnings))],
    review: review ?? null,
    readings: readings.map(({ id, startedAt, finishedAt }) => ({
      id,
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt?.toISOString() ?? null,
    })),
    excerpt: rows[0] ? firstLines(db, rows[0].id) : null,
    // The others have no use for a path of the server.
    folder: viewer.role === "admin" ? (folder?.path ?? null) : null,
    files: sourceFilesOf(db, workId),
  };
}

function sourceFilesOf(db: Db, workId: string): WorkDetail["files"] {
  const texts = db
    .select({ path: chapters.sourceFile, size: chapters.sourceSize, modifiedMs: chapters.sourceModifiedMs })
    .from(chapters)
    .where(and(eq(chapters.workId, workId), isNull(chapters.removedAt)))
    .orderBy(asc(chapters.sort))
    .all();
  const media = db
    .select({ path: sourceFiles.path, size: sourceFiles.size, modifiedMs: sourceFiles.modifiedMs })
    .from(sourceFiles)
    .where(eq(sourceFiles.workId, workId))
    .orderBy(asc(sourceFiles.path))
    .all();
  return [...texts, ...media].flatMap(({ path, size, modifiedMs }) =>
    path === null ? [] : [{ path, size: size ?? 0, modifiedAt: new Date(modifiedMs ?? 0).toISOString() }],
  );
}

function firstLines(db: Db, chapterId: string): string | null {
  const row = db.get<{ text: string } | undefined>(sql`
    select text from search_blocks where chapter_id = ${chapterId} and type = 'paragraph' order by id limit 1`);
  if (!row) return null;
  const text = row.text.replaceAll("\n", " ");
  return text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH).replace(/\s+\S*$/, "")}…` : text;
}

export function getAlbum(db: Db, userId: string, workId: string): AlbumItem[] {
  return db
    .select({ media: chapterMedia, number: chapters.number, position: readingPositions })
    .from(chapterMedia)
    .innerJoin(chapters, eq(chapters.id, chapterMedia.chapterId))
    .leftJoin(
      readingPositions,
      and(eq(readingPositions.chapterId, chapters.id), eq(readingPositions.userId, userId)),
    )
    .innerJoin(works, eq(works.id, chapters.workId))
    .where(and(eq(works.id, workId), isNull(works.removedAt), isNull(chapters.removedAt)))
    .orderBy(asc(chapters.sort), asc(chapterMedia.position))
    .all()
    .map(({ media: { position: _, progress, ...item }, number, position }) => ({
      ...item,
      chapterNumber: number,
      reached:
        position !== null && (position.finishedAt !== null || progress <= position.locator.chapterProgress),
    }));
}

/** Every chapter that can be read, in order, with the bytes of its text and of its media. */
export const getSizes = (db: Db, workId: string): ChapterSize[] =>
  db.all<ChapterSize>(sql`
    select c.id, c.revision, length(cast(r.document as blob)) as text,
      ifnull(sum(case when a.mime like 'image/%' then a.size end), 0) as pictures,
      ifnull(sum(case when a.mime not like 'image/%' then a.size end), 0) as sounds
    from chapters c
    join chapter_revisions r on r.chapter_id = c.id and r.revision = c.revision
    left join chapter_media m on m.chapter_id = c.id
    left join assets a on a.id in (m.asset_id, m.poster_id)
    where c.work_id = ${workId} and c.removed_at is null
    group by c.id order by c.sort, c.source_file`);

export function getChapter(db: Db, userId: string, chapterId: string): Chapter | null {
  const found = db
    .select({ chapter: chapters, folder: linkedFolders.path })
    .from(chapters)
    .innerJoin(works, eq(works.id, chapters.workId))
    .leftJoin(linkedFolders, eq(linkedFolders.workId, works.id))
    .where(and(eq(chapters.id, chapterId), isNull(works.removedAt)))
    .get();
  // Without its file it can still be read, for its notes. One in the trash cannot.
  if (!found || (found.chapter.removedAt && found.folder === null)) return null;
  const { chapter } = found;
  const revision = db
    .select()
    .from(chapterRevisions)
    .where(and(eq(chapterRevisions.chapterId, chapterId), eq(chapterRevisions.revision, chapter.revision)))
    .get();
  if (!revision) return null;
  const siblings = db
    .select({ id: chapters.id })
    .from(chapters)
    .where(and(eq(chapters.workId, chapter.workId), isNull(chapters.removedAt), gt(chapters.revision, 0)))
    .orderBy(asc(chapters.sort), asc(chapters.sourceFile))
    .all();
  const index = siblings.findIndex((row) => row.id === chapterId);
  const position = db
    .select()
    .from(readingPositions)
    .where(and(eq(readingPositions.chapterId, chapterId), eq(readingPositions.userId, userId)))
    .get();
  const reset = db
    .select()
    .from(readingResets)
    .where(and(eq(readingResets.chapterId, chapterId), eq(readingResets.userId, userId)))
    .get();
  return {
    id: chapter.id,
    workId: chapter.workId,
    number: chapter.number,
    title: chapter.title,
    revision: chapter.revision,
    words: chapter.words,
    pages: chapter.pages,
    document: revision.document,
    position:
      position && position.readAt > NEVER_OPENED
        ? {
            locator: position.locator,
            readAt: position.readAt.toISOString(),
            finished: position.finishedAt !== null,
          }
        : null,
    resetAt: reset?.resetAt.toISOString() ?? null,
    ahead: readAhead(db, userId, chapter),
    previousId: siblings[index - 1]?.id ?? null,
    nextId: index === -1 ? null : (siblings[index + 1]?.id ?? null),
  };
}

/** The last one that was opened, of the chapters that come after. */
function readAhead(db: Db, userId: string, { workId, sort }: typeof chapters.$inferSelect): Chapter["ahead"] {
  const found = db
    .select({
      chapterId: chapters.id,
      number: chapters.number,
      readAt: readingPositions.readAt,
      device: readingPositions.device,
    })
    .from(readingPositions)
    .innerJoin(chapters, eq(chapters.id, readingPositions.chapterId))
    .where(
      and(
        eq(readingPositions.userId, userId),
        gt(readingPositions.readAt, NEVER_OPENED),
        eq(chapters.workId, workId),
        gt(chapters.sort, sort),
        gt(chapters.revision, 0),
        isNull(chapters.removedAt),
      ),
    )
    .orderBy(desc(readingPositions.readAt))
    .get();
  return found ? { ...found, readAt: found.readAt.toISOString() } : null;
}

const summarizeChapter = (row: ChapterRow, media: MediaCounts): ChapterSummary => ({
  id: row.id,
  number: row.number,
  title: row.title,
  narrator: row.narrator,
  words: row.words,
  pages: row.pages,
  media,
  addedAt: new Date(row.createdAt).toISOString(),
  isNew: row.initial === 0,
  progress: row.progress ?? 0,
  finished: row.finishedAt !== null,
});

const currentReading = (last: Latest, total: Totals): Reading => ({
  chapterId: last.id,
  chapterNumber: last.number,
  chapterTitle: last.title,
  chapterProgress: last.progress,
  chapterFinished: last.finishedAt !== null,
  workProgress: effortOf(total) === 0 ? 0 : total.read / effortOf(total),
  // A chapter marked as read without opening it only has the date of the mark.
  readAt: new Date(last.readAt || (last.finishedAt ?? 0)).toISOString(),
});

function stateOf(
  reading: Reading | null,
  total: Totals | undefined,
  chosen: typeof workStates.$inferSelect | null,
): WorkState {
  if (chosen && (!reading || Date.parse(reading.readAt) <= chosen.updatedAt.getTime())) return chosen.state;
  if (!reading || !total) return "pending";
  return total.finished === total.chapterCount ? "finished" : "reading";
}
