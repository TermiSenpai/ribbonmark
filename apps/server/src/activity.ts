import {
  type ActivityOverview,
  type ActivityRange,
  type FinishedWork,
  type ReadingSpeed,
  type Review,
  type Session,
  type SessionInput,
  SLOWEST_READING,
} from "@app/api-contract";
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { type Viewer, visible } from "./accounts/access.ts";
import { isLastChange } from "./changes.ts";
import type { Db } from "./db/database.ts";
import {
  chapters,
  type PastPosition,
  pastReadings,
  readingPositions,
  readingResets,
  readingSessions,
  reviews,
  works,
} from "./db/schema.ts";
import { createId } from "./ids.ts";
import { getPreferences } from "./organization.ts";
import { forgetPlaces } from "./reading.ts";

/** The speed is the one of the last sessions: whoever reads more ends up reading faster. */
const SPEED_SESSIONS = 200;
const MIN_SPEED_SECONDS = 600;

/** False when there is no such chapter, or the session belongs to someone else. */
export function saveSession(db: Db, userId: string, id: string, input: SessionInput): boolean {
  const { chapterId } = input;
  if (!db.select({ id: chapters.id }).from(chapters).where(eq(chapters.id, chapterId)).get()) return false;
  if (getPreferences(db, userId).keepsHistory === false) return true;
  const current = db.select().from(readingSessions).where(eq(readingSessions.id, id)).get();
  if (current && (current.userId !== userId || current.chapterId !== chapterId)) return false;
  // What was sent last may arrive first.
  const values = {
    updatedAt: new Date(Math.max(Date.parse(input.updatedAt), current?.updatedAt.getTime() ?? 0)),
    seconds: Math.max(input.seconds, current?.seconds ?? 0),
    words: Math.max(input.words, current?.words ?? 0),
    pages: Math.max(input.pages, current?.pages ?? 0),
    finished: input.finished || (current?.finished ?? false),
  };
  db.insert(readingSessions)
    .values({ id, userId, chapterId, day: input.day, startedAt: new Date(input.startedAt), ...values })
    .onConflictDoUpdate({ target: readingSessions.id, set: values })
    .run();
  return true;
}

const inRange = (userId: string, { from, to }: ActivityRange) =>
  and(
    eq(readingSessions.userId, userId),
    from ? gte(readingSessions.day, from) : undefined,
    to ? lte(readingSessions.day, to) : undefined,
  );

export function listSessions(db: Db, viewer: Viewer, range: ActivityRange): Session[] {
  const size = new Map(
    db
      .select({ workId: chapters.workId, count: sql<number>`count(*)` })
      .from(chapters)
      .where(sql`${chapters.removedAt} is null and ${chapters.revision} > 0`)
      .groupBy(chapters.workId)
      .all()
      .map(({ workId, count }) => [workId, count]),
  );
  return db
    .select({ session: readingSessions, chapter: chapters, work: works })
    .from(readingSessions)
    .innerJoin(chapters, eq(chapters.id, readingSessions.chapterId))
    .innerJoin(works, eq(works.id, chapters.workId))
    .where(
      and(inRange(viewer.id, range), visible(viewer), range.workId ? eq(works.id, range.workId) : undefined),
    )
    .orderBy(desc(readingSessions.day), desc(readingSessions.startedAt))
    .all()
    .map(({ session: { userId: _, startedAt, updatedAt, ...session }, chapter, work }) => ({
      ...session,
      startedAt: startedAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
      workId: work.id,
      workTitle: work.title,
      workAuthors: work.authors,
      workKind: work.kind,
      workChapters: size.get(work.id) ?? 0,
      coverAssetId: work.coverAssetId,
      chapterNumber: chapter.number,
      chapterTitle: chapter.title,
      available: work.removedAt === null && chapter.removedAt === null,
    }));
}

export function deleteActivity(db: Db, userId: string, range: ActivityRange) {
  const ofWork = range.workId
    ? inArray(
        readingSessions.chapterId,
        db.select({ id: chapters.id }).from(chapters).where(eq(chapters.workId, range.workId)),
      )
    : undefined;
  db.delete(readingSessions)
    .where(and(inRange(userId, range), ofWork))
    .run();
}

export function getActivity(db: Db, viewer: Viewer): ActivityOverview {
  const userId = viewer.id;
  const days = db
    .select({ day: readingSessions.day, seconds: sql<number>`sum(${readingSessions.seconds})` })
    .from(readingSessions)
    .where(eq(readingSessions.userId, userId))
    .groupBy(readingSessions.day)
    .orderBy(readingSessions.day)
    .all();
  return { days, finished: finishedWorks(db, viewer), speed: speedOf(db, userId) };
}

/** Works read to the end, also the earlier times. One that was only marked as read does not count. */
function finishedWorks(db: Db, viewer: Viewer): FinishedWork[] {
  const userId = viewer.id;
  const rows = db.all<{ workId: string; finishedAt: number }>(sql`
    with read_here as (
      select distinct c.work_id as id from reading_sessions s join chapters c on c.id = s.chapter_id
      where s.user_id = ${userId}
    )
    select workId, finishedAt from (
      select c.work_id as workId, max(p.finished_at) as finishedAt
      from chapters c left join reading_positions p on p.chapter_id = c.id and p.user_id = ${userId}
      where c.removed_at is null and c.revision > 0
      group by c.work_id having count(*) = count(p.finished_at)
      union all
      select work_id, finished_at from past_readings where user_id = ${userId} and finished_at is not null
    ) where workId in (select id from read_here)
      and exists (select 1 from works w where w.id = workId and ${visible(viewer, sql`w`)})
    order by finishedAt`);
  return rows.map(({ workId, finishedAt }) => ({ workId, finishedAt: new Date(finishedAt).toISOString() }));
}

function speedOf(db: Db, userId: string): ReadingSpeed {
  const perMinute = (column: "words" | "pages") => {
    const { amount, seconds } = db.get<{ amount: number | null; seconds: number | null }>(sql`
      select sum(amount) as amount, sum(seconds) as seconds from (
        select ${sql.identifier(column)} as amount, seconds from reading_sessions
        where user_id = ${userId} and ${sql.identifier(column)} * 60.0 >= seconds * ${SLOWEST_READING[column]}
          and ${sql.identifier(column)} > 0
        order by started_at desc limit ${SPEED_SESSIONS}
      )`);
    return seconds && amount && seconds >= MIN_SPEED_SECONDS ? (amount / seconds) * 60 : null;
  };
  return { wordsPerMinute: perMinute("words"), pagesPerMinute: perMinute("pages") };
}

export function saveReview(
  db: Db,
  userId: string,
  workId: string,
  { rating, text }: Review,
  updatedAt = new Date(),
): boolean {
  if (!db.select({ id: works.id }).from(works).where(eq(works.id, workId)).get()) return false;
  if (!isLastChange(db, userId, `review:${workId}`, updatedAt)) return true;
  if (rating === null && text === "") {
    db.delete(reviews)
      .where(and(eq(reviews.userId, userId), eq(reviews.workId, workId)))
      .run();
    return true;
  }
  const values = { rating, text, updatedAt };
  db.insert(reviews)
    .values({ userId, workId, ...values })
    .onConflictDoUpdate({ target: [reviews.userId, reviews.workId], set: values })
    .run();
  return true;
}

/** Keeps the reading in course among the earlier ones. Null when there is none. */
export function startAgain(db: Db, userId: string, workId: string): string | null {
  return db.transaction((tx) => {
    const published = tx
      .select({ id: chapters.id, removedAt: chapters.removedAt, revision: chapters.revision })
      .from(chapters)
      .where(eq(chapters.workId, workId))
      .all();
    const ids = published.map((chapter) => chapter.id);
    const places = tx
      .select()
      .from(readingPositions)
      .where(and(eq(readingPositions.userId, userId), inArray(readingPositions.chapterId, ids)))
      .all();
    if (places.length === 0) return null;

    const finished = new Map(places.map((place) => [place.chapterId, place.finishedAt?.getTime()]));
    const inWork = published.filter((chapter) => chapter.removedAt === null && chapter.revision > 0);
    const ends = inWork.map((chapter) => finished.get(chapter.id));
    const finishedAt = ends.every((end) => end !== undefined) ? Math.max(...ends) : null;
    const previous = tx
      .select()
      .from(pastReadings)
      .where(and(eq(pastReadings.userId, userId), eq(pastReadings.workId, workId)))
      .orderBy(desc(pastReadings.endedAt))
      .get();
    const first = tx
      .select({ at: sql<number | null>`min(${readingSessions.startedAt})` })
      .from(readingSessions)
      .where(
        and(
          eq(readingSessions.userId, userId),
          inArray(readingSessions.chapterId, ids),
          previous ? gte(readingSessions.startedAt, previous.endedAt) : undefined,
        ),
      )
      .get();
    const dates = places.flatMap(({ readAt, finishedAt: end }) => [readAt.getTime(), end?.getTime() ?? 0]);
    const startedAt = Math.min(...dates.filter((date) => date > 0), first?.at ?? Number.POSITIVE_INFINITY);

    const id = createId();
    const positions = places.map(
      ({ chapterId, locator, readAt, finishedAt: end }): PastPosition => ({
        chapterId,
        locator,
        readAt: readAt.getTime(),
        finishedAt: end?.getTime() ?? null,
      }),
    );
    tx.insert(pastReadings)
      .values({
        id,
        userId,
        workId,
        startedAt: new Date(startedAt),
        finishedAt: finishedAt === null ? null : new Date(finishedAt),
        endedAt: new Date(),
        positions,
      })
      .run();
    forgetPlaces(tx, userId, ids);
    return id;
  });
}

/** Undoes `startAgain`. What was read since then is replaced. */
export function restoreReading(db: Db, userId: string, id: string): boolean {
  return db.transaction((tx) => {
    const reading = tx
      .select()
      .from(pastReadings)
      .where(and(eq(pastReadings.id, id), eq(pastReadings.userId, userId)))
      .get();
    if (!reading) return false;
    const ids = tx
      .select({ id: chapters.id })
      .from(chapters)
      .where(eq(chapters.workId, reading.workId))
      .all()
      .map((chapter) => chapter.id);
    tx.delete(readingPositions)
      .where(and(eq(readingPositions.userId, userId), inArray(readingPositions.chapterId, ids)))
      .run();
    tx.delete(readingResets)
      .where(and(eq(readingResets.userId, userId), inArray(readingResets.chapterId, ids)))
      .run();
    for (const place of reading.positions) {
      if (!ids.includes(place.chapterId)) continue;
      tx.insert(readingPositions)
        .values({
          userId,
          chapterId: place.chapterId,
          locator: place.locator,
          readAt: new Date(place.readAt),
          finishedAt: place.finishedAt === null ? null : new Date(place.finishedAt),
        })
        .run();
    }
    tx.delete(pastReadings).where(eq(pastReadings.id, id)).run();
    return true;
  });
}
