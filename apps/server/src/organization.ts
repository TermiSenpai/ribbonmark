import type { List, ListInput, ManualState, Preferences } from "@app/api-contract";
import { and, asc, eq, inArray, not, type SQL } from "drizzle-orm";
import { type Viewer, visible } from "./accounts/access.ts";
import { isLastChange } from "./changes.ts";
import type { Db } from "./db/database.ts";
import { chapters, lists, listWorks, preferences, readingPositions, workStates, works } from "./db/schema.ts";
import { forgetPlaces, wasReset } from "./reading.ts";

/** Date of a chapter that was marked as read without being opened. */
export const NEVER_OPENED = new Date(0);

export function setWorkState(
  db: Db,
  userId: string,
  workId: string,
  state: ManualState | null,
  updatedAt = new Date(),
): boolean {
  if (!db.select({ id: works.id }).from(works).where(eq(works.id, workId)).get()) return false;
  if (!isLastChange(db, userId, `state:${workId}`, updatedAt)) return true;
  if (state === null) {
    db.delete(workStates)
      .where(and(eq(workStates.userId, userId), eq(workStates.workId, workId)))
      .run();
    return true;
  }
  const values = { state, updatedAt };
  db.insert(workStates)
    .values({ userId, workId, ...values })
    .onConflictDoUpdate({ target: [workStates.userId, workStates.workId], set: values })
    .run();
  return true;
}

/** Marks chapters as read keeping the place in the ones already opened, or as if they were never opened. */
export function markChapters(
  db: Db,
  userId: string,
  workId: string,
  chapterIds: string[],
  finished: boolean,
  finishedAt = new Date(),
): boolean {
  return db.transaction((tx) => {
    const known = new Map(
      tx
        .select({ id: chapters.id, revision: chapters.revision })
        .from(chapters)
        .where(eq(chapters.workId, workId))
        .all()
        .map((chapter) => [chapter.id, chapter.revision]),
    );
    if (!chapterIds.every((id) => known.has(id))) return false;
    if (!finished) {
      forgetPlaces(tx, userId, chapterIds, finishedAt);
      return true;
    }
    for (const chapterId of chapterIds) {
      if (wasReset(tx, userId, chapterId, finishedAt)) continue;
      const key = and(eq(readingPositions.userId, userId), eq(readingPositions.chapterId, chapterId));
      const current = tx.select().from(readingPositions).where(key).get();
      if (current) {
        if (!current.finishedAt) tx.update(readingPositions).set({ finishedAt }).where(key).run();
        continue;
      }
      const target = { type: "page", pageId: "", index: 0 } as const;
      const locator = { chapterId, contentRevision: known.get(chapterId)!, target, chapterProgress: 0 };
      tx.insert(readingPositions)
        .values({ userId, chapterId, locator, readAt: NEVER_OPENED, finishedAt })
        .run();
    }
    return true;
  });
}

export const getLists = (db: Db, viewer: Viewer): List[] => listsOf(db, viewer.id, visible(viewer));

/** Without a condition, also with the works that they cannot see now. */
export function listsOf(db: Db, userId: string, condition?: SQL): List[] {
  const rows = db
    .select()
    .from(lists)
    .where(eq(lists.userId, userId))
    .orderBy(asc(lists.createdAt), asc(lists.id))
    .all();
  const items = db
    .select({ listId: listWorks.listId, workId: listWorks.workId })
    .from(listWorks)
    .innerJoin(lists, eq(lists.id, listWorks.listId))
    .innerJoin(works, eq(works.id, listWorks.workId))
    .where(and(eq(lists.userId, userId), condition))
    .orderBy(asc(listWorks.position))
    .all();
  const byList = Map.groupBy(items, (item) => item.listId);
  return rows.map(({ id, name, rules }) => ({
    id,
    name,
    rules,
    workIds: byList.get(id)?.map((item) => item.workId) ?? [],
  }));
}

/** False when the list belongs to someone else. */
export function saveList(db: Db, userId: string, id: string, { name, rules }: ListInput): boolean {
  const current = db.select().from(lists).where(eq(lists.id, id)).get();
  if (current && current.userId !== userId) return false;
  db.insert(lists)
    .values({ id, userId, name, rules, createdAt: new Date() })
    .onConflictDoUpdate({ target: lists.id, set: { name, rules } })
    .run();
  return true;
}

/** The ones that they cannot see now stay at the end, for when they can. */
export function setListWorks(db: Db, viewer: Viewer, listId: string, workIds: string[]): boolean {
  const unique = [...new Set(workIds)];
  return db.transaction((tx) => {
    const list = tx
      .select({ id: lists.id })
      .from(lists)
      .where(and(eq(lists.id, listId), eq(lists.userId, viewer.id)))
      .get();
    const found = tx
      .select({ id: works.id })
      .from(works)
      .where(and(inArray(works.id, unique), visible(viewer)))
      .all();
    if (!list || found.length !== unique.length) return false;
    const unseen = tx
      .select({ id: works.id })
      .from(listWorks)
      .innerJoin(works, eq(works.id, listWorks.workId))
      .where(and(eq(listWorks.listId, listId), not(visible(viewer))))
      .orderBy(asc(listWorks.position))
      .all()
      .map(({ id }) => id);
    tx.delete(listWorks).where(eq(listWorks.listId, listId)).run();
    [...unique, ...unseen].forEach((workId, position) => {
      tx.insert(listWorks).values({ listId, workId, position }).run();
    });
    return true;
  });
}

export function deleteList(db: Db, userId: string, id: string) {
  db.delete(lists)
    .where(and(eq(lists.id, id), eq(lists.userId, userId)))
    .run();
}

export const getPreferences = (db: Db, userId: string): Preferences =>
  db.select().from(preferences).where(eq(preferences.userId, userId)).get()?.values ?? {};

export function savePreferences(db: Db, userId: string, changes: Preferences, at = new Date()): Preferences {
  const last = Object.entries(changes).filter(([name]) => isLastChange(db, userId, `preference:${name}`, at));
  const values: Preferences = { ...getPreferences(db, userId), ...Object.fromEntries(last) };
  db.insert(preferences)
    .values({ userId, values })
    .onConflictDoUpdate({ target: preferences.userId, set: { values } })
    .run();
  return values;
}
