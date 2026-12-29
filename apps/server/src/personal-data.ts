import { createHash } from "node:crypto";
import type { ChapterData, PersonalData, PersonalDataResult, WorkData } from "@app/api-contract";
import { resolveAnchor } from "@app/content";
import { and, asc, eq } from "drizzle-orm";
import { type Viewer, visible } from "./accounts/access.ts";
import type { Db, Transaction } from "./db/database.ts";
import {
  annotations,
  chapterRevisions,
  chapters,
  lists,
  listWorks,
  type PastPosition,
  pastReadings,
  preferences,
  readerSettings,
  readingPositions,
  readingResets,
  readingSessions,
  reviews,
  workStates,
  works,
} from "./db/schema.ts";
import { getPreferences, listsOf } from "./organization.ts";
import { getReaderSettings } from "./reading.ts";

const iso = (date: Date) => date.toISOString();
const isoOrNull = (date: Date | null) => date && iso(date);
const dateOrNull = (date: string | null) => (date === null ? null : new Date(date));

/** Everything that someone has done here with the works, without the works. */
export function exportPersonalData(db: Db, userId: string): PersonalData {
  const mine = { places: readingPositions, sessions: readingSessions, notes: annotations } as const;
  const places = db.select().from(mine.places).where(eq(mine.places.userId, userId)).all();
  const sessions = db
    .select()
    .from(mine.sessions)
    .where(eq(mine.sessions.userId, userId))
    .orderBy(asc(mine.sessions.startedAt), asc(mine.sessions.id))
    .all();
  const notes = db
    .select()
    .from(mine.notes)
    .where(eq(mine.notes.userId, userId))
    .orderBy(asc(mine.notes.createdAt), asc(mine.notes.id))
    .all();
  const readings = db
    .select()
    .from(pastReadings)
    .where(eq(pastReadings.userId, userId))
    .orderBy(asc(pastReadings.endedAt), asc(pastReadings.id))
    .all();
  const states = db.select().from(workStates).where(eq(workStates.userId, userId)).all();
  const opinions = db.select().from(reviews).where(eq(reviews.userId, userId)).all();
  const ownLists = db.select().from(lists).where(eq(lists.userId, userId)).all();
  const settings = getReaderSettings(db, userId);
  const listed = listsOf(db, userId);

  const placeOf = new Map(places.map((place) => [place.chapterId, place]));
  const sessionsOf = Map.groupBy(sessions, (session) => session.chapterId);
  const notesOf = Map.groupBy(notes, (note) => note.chapterId);
  const readingsOf = Map.groupBy(readings, (reading) => reading.workId);
  const stateOf = new Map(states.map((state) => [state.workId, state]));
  const reviewOf = new Map(opinions.map((review) => [review.workId, review]));
  const named = {
    chapters: new Set([
      ...[placeOf, sessionsOf, notesOf].flatMap((some) => [...some.keys()]),
      ...readings.flatMap((reading) => reading.positions.map((place) => place.chapterId)),
    ]),
    works: new Set([
      ...[readingsOf, stateOf, reviewOf].flatMap((some) => [...some.keys()]),
      ...listed.flatMap((list) => list.workIds),
      ...Object.keys(settings).flatMap((scope) => workOfScope(scope) ?? []),
    ]),
  };

  const chapterData = ({ id, number, title }: typeof chapters.$inferSelect): ChapterData => {
    const place = placeOf.get(id);
    return {
      id,
      number,
      title,
      ...(place && {
        place: {
          locator: place.locator,
          readAt: iso(place.readAt),
          finishedAt: isoOrNull(place.finishedAt),
        },
      }),
      ...(notesOf.has(id) && {
        annotations: notesOf.get(id)!.map((note) => ({
          id: note.id,
          kind: note.kind,
          color: note.color,
          note: note.note,
          anchor: note.anchor,
          createdAt: iso(note.createdAt),
          updatedAt: iso(note.updatedAt),
        })),
      }),
      ...(sessionsOf.has(id) && {
        sessions: sessionsOf
          .get(id)!
          .map(({ userId: _, chapterId: __, startedAt, updatedAt, ...session }) => ({
            ...session,
            startedAt: iso(startedAt),
            updatedAt: iso(updatedAt),
          })),
      }),
    };
  };
  const chaptersOf = Map.groupBy(
    db
      .select()
      .from(chapters)
      .orderBy(asc(chapters.sort), asc(chapters.id))
      .all()
      .filter((chapter) => named.chapters.has(chapter.id)),
    (chapter) => chapter.workId,
  );
  const workData = ({ id, title, authors }: typeof works.$inferSelect): WorkData => {
    const state = stateOf.get(id);
    const review = reviewOf.get(id);
    return {
      id,
      title,
      authors,
      ...(state && { state: { state: state.state, updatedAt: iso(state.updatedAt) } }),
      ...(review && {
        review: { rating: review.rating, text: review.text, updatedAt: iso(review.updatedAt) },
      }),
      ...(readingsOf.has(id) && {
        readings: readingsOf.get(id)!.map((reading) => ({
          id: reading.id,
          startedAt: iso(reading.startedAt),
          finishedAt: isoOrNull(reading.finishedAt),
          endedAt: iso(reading.endedAt),
          places: reading.positions.map(({ chapterId, locator, readAt, finishedAt }) => ({
            chapterId,
            locator,
            readAt: iso(new Date(readAt)),
            finishedAt: finishedAt === null ? null : iso(new Date(finishedAt)),
          })),
        })),
      }),
      chapters: (chaptersOf.get(id) ?? []).map(chapterData),
    };
  };
  return {
    format: "personal-data",
    version: 1,
    exportedAt: iso(new Date()),
    preferences: getPreferences(db, userId),
    readerSettings: settings,
    lists: listed.map((list) => ({
      ...list,
      createdAt: iso(ownLists.find(({ id }) => id === list.id)!.createdAt),
    })),
    works: db
      .select()
      .from(works)
      .orderBy(asc(works.createdAt), asc(works.id))
      .all()
      .filter((work) => named.works.has(work.id) || chaptersOf.has(work.id))
      .map(workData),
  };
}

const WORK_SCOPE = "work:";
const workOfScope = (scope: string) =>
  scope.startsWith(WORK_SCOPE) ? scope.slice(WORK_SCOPE.length) : undefined;

/**
 * Adds to what someone has here what a file brings, that may come from another installation. Of what is
 * in both, the most recent stays; the choices without a date are the ones of the file.
 */
export function importPersonalData(db: Db, viewer: Viewer, data: PersonalData): PersonalDataResult {
  const userId = viewer.id;
  return db.transaction((tx) => {
    const { workIds, missing } = findWorks(tx, viewer, data.works);
    for (const work of data.works) {
      const workId = workIds.get(work.id);
      if (workId) importWork(tx, userId, workId, work);
    }
    for (const { id: fileId, name, rules, createdAt, workIds: listed } of data.lists) {
      const id = freeId(userId, fileId, tx.select().from(lists).where(eq(lists.id, fileId)).get());
      tx.insert(lists)
        .values({ id, userId, name, rules, createdAt: new Date(createdAt) })
        .onConflictDoUpdate({ target: lists.id, set: { name, rules } })
        .run();
      const here = tx.select().from(listWorks).where(eq(listWorks.listId, id)).all();
      const last = Math.max(-1, ...here.map((item) => item.position));
      listed
        .flatMap((workId) => workIds.get(workId) ?? [])
        .filter((workId) => !here.some((item) => item.workId === workId))
        .forEach((workId, index) => {
          tx.insert(listWorks)
            .values({ listId: id, workId, position: last + 1 + index })
            .onConflictDoNothing()
            .run();
        });
    }
    for (const [fileScope, values] of Object.entries(data.readerSettings)) {
      const fileWork = workOfScope(fileScope);
      const workId = fileWork && workIds.get(fileWork);
      if (fileWork && !workId) continue;
      const scope = workId ? `${WORK_SCOPE}${workId}` : fileScope;
      tx.insert(readerSettings)
        .values({ userId, scope, values })
        .onConflictDoUpdate({ target: [readerSettings.userId, readerSettings.scope], set: { values } })
        .run();
    }
    const current = tx.select().from(preferences).where(eq(preferences.userId, userId)).get();
    const values = { ...current?.values, ...data.preferences };
    tx.insert(preferences)
      .values({ userId, values })
      .onConflictDoUpdate({ target: preferences.userId, set: { values } })
      .run();
    return { works: workIds.size, missing };
  });
}

const sameName = (text: string) => text.normalize("NFKC").trim().toLocaleLowerCase();
const signature = ({ title, authors }: { title: string; authors: string[] }) =>
  JSON.stringify([sameName(title), authors.map(sameName).sort()]);

/** The work of this library for every one of the file: the same one, or another with its title and authors. */
function findWorks(tx: Transaction, viewer: Viewer, wanted: WorkData[]) {
  const here = tx.select().from(works).where(visible(viewer)).orderBy(asc(works.createdAt)).all();
  const byId = new Set(here.map((work) => work.id));
  const byName = new Map(
    here
      .filter((work) => work.removedAt === null)
      .reverse()
      .map((work) => [signature(work), work.id]),
  );
  const workIds = new Map<string, string>();
  const missing: string[] = [];
  for (const work of wanted) {
    const id = byId.has(work.id) ? work.id : byName.get(signature(work));
    if (id) workIds.set(work.id, id);
    else missing.push(work.title);
  }
  return { workIds, missing };
}

/** Two people of the same server may bring in the same file. The id is always the same for each of them. */
function freeId(userId: string, id: string, taken: { userId: string } | undefined): string {
  if (!taken || taken.userId === userId) return id;
  const hash = createHash("sha256").update(`${userId}:${id}`).digest("hex");
  return [hash.slice(0, 8), hash.slice(8, 12), `8${hash.slice(13, 16)}`, `8${hash.slice(17, 20)}`]
    .concat(hash.slice(20, 32))
    .join("-");
}

function importWork(tx: Transaction, userId: string, workId: string, work: WorkData) {
  const { state, review, readings = [] } = work;
  if (state) {
    const key = and(eq(workStates.userId, userId), eq(workStates.workId, workId));
    const current = tx.select().from(workStates).where(key).get();
    const values = { state: state.state, updatedAt: new Date(state.updatedAt) };
    if (!current)
      tx.insert(workStates)
        .values({ userId, workId, ...values })
        .run();
    else if (current.updatedAt < values.updatedAt) tx.update(workStates).set(values).where(key).run();
  }
  if (review) {
    const key = and(eq(reviews.userId, userId), eq(reviews.workId, workId));
    const current = tx.select().from(reviews).where(key).get();
    const values = { ...review, updatedAt: new Date(review.updatedAt) };
    if (!current)
      tx.insert(reviews)
        .values({ userId, workId, ...values })
        .run();
    else if (current.updatedAt < values.updatedAt) tx.update(reviews).set(values).where(key).run();
  }

  const here = tx.select().from(chapters).where(eq(chapters.workId, workId)).all();
  const known = new Set(here.map((chapter) => chapter.id));
  const byNumber = new Map(
    here
      .filter((chapter) => chapter.removedAt === null && chapter.revision > 0)
      .map((chapter) => [chapter.number, chapter.id]),
  );
  const chapterIds = new Map<string, string>();
  for (const { id, number } of work.chapters) {
    const found = known.has(id) ? id : byNumber.get(number);
    if (found) chapterIds.set(id, found);
  }
  for (const chapter of work.chapters) {
    const chapterId = chapterIds.get(chapter.id);
    if (chapterId) importChapter(tx, userId, chapterId, chapter);
  }
  for (const reading of readings) {
    const taken = tx.select().from(pastReadings).where(eq(pastReadings.id, reading.id)).get();
    const positions = reading.places.flatMap(({ chapterId: fileId, locator, readAt, finishedAt }) => {
      const chapterId = chapterIds.get(fileId);
      if (!chapterId) return [];
      const place: PastPosition = {
        chapterId,
        locator: { ...locator, chapterId },
        readAt: Date.parse(readAt),
        finishedAt: finishedAt === null ? null : Date.parse(finishedAt),
      };
      return [place];
    });
    tx.insert(pastReadings)
      .values({
        id: freeId(userId, reading.id, taken),
        userId,
        workId,
        startedAt: new Date(reading.startedAt),
        finishedAt: dateOrNull(reading.finishedAt),
        endedAt: new Date(reading.endedAt),
        positions,
      })
      .onConflictDoNothing()
      .run();
  }
}

function importChapter(tx: Transaction, userId: string, chapterId: string, chapter: ChapterData) {
  if (chapter.place) importPlace(tx, userId, chapterId, chapter.place);

  for (const { id: fileId, ...session } of chapter.sessions ?? []) {
    const taken = tx.select().from(readingSessions).where(eq(readingSessions.id, fileId)).get();
    tx.insert(readingSessions)
      .values({
        id: freeId(userId, fileId, taken),
        userId,
        chapterId,
        ...session,
        startedAt: new Date(session.startedAt),
        updatedAt: new Date(session.updatedAt),
      })
      .onConflictDoNothing()
      .run();
  }

  if (!chapter.annotations?.length) return;
  const text = tx
    .select({ revision: chapters.revision, document: chapterRevisions.document })
    .from(chapters)
    .innerJoin(
      chapterRevisions,
      and(eq(chapterRevisions.chapterId, chapters.id), eq(chapterRevisions.revision, chapters.revision)),
    )
    .where(eq(chapters.id, chapterId))
    .get();
  for (const { id: fileId, ...note } of chapter.annotations) {
    const taken = tx.select().from(annotations).where(eq(annotations.id, fileId)).get();
    const id = freeId(userId, fileId, taken);
    const current = id === fileId ? taken : undefined;
    const updatedAt = new Date(note.updatedAt);
    if (current && current.updatedAt >= updatedAt) continue;
    // The number of a revision says nothing in another installation.
    const isSameText = chapterId === chapter.id && text?.revision === note.anchor.contentRevision;
    const anchor = isSameText
      ? note.anchor
      : text && resolveAnchor(text.document, text.revision, note.anchor);
    const values = {
      ...note,
      chapterId,
      anchor: anchor ?? note.anchor,
      located: !!anchor,
      createdAt: new Date(note.createdAt),
      updatedAt,
    };
    tx.insert(annotations)
      .values({ id, userId, ...values })
      .onConflictDoUpdate({ target: annotations.id, set: values })
      .run();
  }
}

function importPlace(
  tx: Transaction,
  userId: string,
  chapterId: string,
  place: NonNullable<ChapterData["place"]>,
) {
  const key = and(eq(readingPositions.userId, userId), eq(readingPositions.chapterId, chapterId));
  const readAt = new Date(place.readAt);
  const finishedAt = dateOrNull(place.finishedAt);
  const reset = tx
    .select()
    .from(readingResets)
    .where(and(eq(readingResets.userId, userId), eq(readingResets.chapterId, chapterId)))
    .get();
  // It went back to not being read after that.
  if (reset && Math.max(readAt.getTime(), finishedAt?.getTime() ?? 0) <= reset.resetAt.getTime()) return;
  const locator = { ...place.locator, chapterId };
  const current = tx.select().from(readingPositions).where(key).get();
  if (!current) {
    tx.insert(readingPositions).values({ userId, chapterId, locator, readAt, finishedAt }).run();
    return;
  }
  tx.update(readingPositions)
    .set({
      ...(readAt > current.readAt && { locator, readAt }),
      finishedAt: current.finishedAt ?? finishedAt,
    })
    .where(key)
    .run();
}
