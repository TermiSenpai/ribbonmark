import type { Library, LibraryDetail } from "@app/api-contract";
import { asc, eq, sql } from "drizzle-orm";
import type { Db } from "../db/database.ts";
import { FIRST_LIBRARY, libraries, libraryAccess, watchedFolders, works } from "../db/schema.ts";
import { createId } from "../ids.ts";
import { Refusal } from "../refusal.ts";
import { libraryFor, type Viewer } from "./access.ts";

/** The first one has no name until someone gives it one: the app calls it in its language. */
export function listLibraries(db: Db, viewer: Viewer): Library[] {
  return db
    .select({ id: libraries.id, name: libraries.name })
    .from(libraries)
    .orderBy(asc(libraries.createdAt), asc(libraries.id))
    .all()
    .filter(({ id }) => viewer.libraryIds?.includes(id) ?? true);
}

export function describeLibraries(db: Db): LibraryDetail[] {
  const access = Map.groupBy(db.select().from(libraryAccess).all(), ({ libraryId }) => libraryId);
  const rows = db.all<{ id: string; name: string; works: number; size: number }>(sql`
    select l.id, l.name,
      (select count(*) from works w where w.library_id = l.id and w.removed_at is null) as works,
      (select ifnull(sum(size), 0) from (
        select distinct a.sha256, a.size from assets a join works w on w.id = a.work_id
        where w.library_id = l.id)) as size
    from libraries l order by l.created_at, l.id`);
  return rows.map((row) => ({ ...row, people: access.get(row.id)?.map(({ userId }) => userId) ?? [] }));
}

export function createLibrary(db: Db, name: string): { id: string } {
  const id = createId();
  db.insert(libraries).values({ id, name, createdAt: new Date() }).run();
  return { id };
}

export function renameLibrary(db: Db, id: string, name: string) {
  const { changes } = db.update(libraries).set({ name }).where(eq(libraries.id, id)).run();
  if (changes === 0) throw new Refusal("notFound");
}

/** Only one that is empty, also of works in the trash and of folders that would fill it. */
export function deleteLibrary(db: Db, id: string) {
  db.transaction((tx) => {
    const used =
      id === FIRST_LIBRARY ||
      tx.select({ id: works.id }).from(works).where(eq(works.libraryId, id)).get() ||
      tx.select({ id: watchedFolders.id }).from(watchedFolders).where(eq(watchedFolders.libraryId, id)).get();
    if (used) throw new Refusal("library.notEmpty");
    if (tx.delete(libraries).where(eq(libraries.id, id)).run().changes === 0) throw new Refusal("notFound");
  });
}

export function setLibraryPeople(db: Db, libraryId: string, userIds: readonly string[]) {
  db.transaction((tx) => {
    if (!tx.select().from(libraries).where(eq(libraries.id, libraryId)).get()) throw new Refusal("notFound");
    tx.delete(libraryAccess).where(eq(libraryAccess.libraryId, libraryId)).run();
    for (const userId of new Set(userIds)) tx.insert(libraryAccess).values({ libraryId, userId }).run();
  });
}

export function moveWork(db: Db, viewer: Viewer, workId: string, libraryId: string) {
  db.update(works)
    .set({ libraryId: libraryFor(db, viewer, libraryId) })
    .where(eq(works.id, workId))
    .run();
}
