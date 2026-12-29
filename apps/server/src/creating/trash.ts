import { TRASH_DAYS, type TrashItem } from "@app/api-contract";
import { and, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { type Viewer, visible } from "../accounts/access.ts";
import type { Db, Transaction } from "../db/database.ts";
import { chapters, linkedFolders, works } from "../db/schema.ts";
import { Refusal } from "../refusal.ts";
import { ignoreFolder } from "../settings.ts";
import { restoreChapter } from "./works.ts";

const DAY_MS = 86_400_000;

/** Also for the ones read from a folder: the folder stays as it is. */
export function removeWork(db: Db, workId: string) {
  const { changes } = db
    .update(works)
    .set({ removedAt: new Date() })
    .where(and(eq(works.id, workId), isNull(works.removedAt)))
    .run();
  if (changes === 0) throw new Refusal("notFound");
}

/** Works, and chapters taken out of a work that is still there. The last one removed goes first. */
export function listTrash(db: Db, viewer: Viewer): TrashItem[] {
  type Row = Omit<TrashItem, "removedAt" | "expiresAt" | "linked"> & { removedAt: number; linked: number };
  const rows = db.all<Row>(sql`
    select 'work' as type, w.id, w.title, null as number, null as workTitle, w.cover_asset_id as coverAssetId,
      count(c.id) as chapterCount, ifnull(sum(ifnull(d.words, c.words)), 0) as words,
      exists (select 1 from linked_folders f where f.work_id = w.id) as linked, w.removed_at as removedAt
    from works w
    left join chapters c on c.work_id = w.id and c.removed_at is null
    left join drafts d on d.chapter_id = c.id
    where w.removed_at is not null and ${visible(viewer, sql`w`)} group by w.id
    union all
    select 'chapter', c.id, case when d.chapter_id is null then c.title else d.title end, c.number, w.title,
      w.cover_asset_id, 1, ifnull(d.words, c.words), 0, c.removed_at
    from chapters c join works w on w.id = c.work_id left join drafts d on d.chapter_id = c.id
    where ${removedChapter} and ${visible(viewer, sql`w`)}
    order by removedAt desc`);
  return rows.map(({ removedAt, linked, ...row }) => ({
    ...row,
    linked: linked === 1,
    removedAt: new Date(removedAt).toISOString(),
    expiresAt: new Date(removedAt + TRASH_DAYS * DAY_MS).toISOString(),
  }));
}

/** In a work read from a folder, a chapter without its file is not in the trash: it may come back by itself. */
const removedChapter = sql`c.removed_at is not null and w.removed_at is null
  and not exists (select 1 from linked_folders f where f.work_id = w.id)`;

export function restoreFromTrash(db: Db, type: TrashItem["type"], id: string) {
  db.transaction((tx) => {
    find(tx, type, id);
    if (type === "work") tx.update(works).set({ removedAt: null }).where(eq(works.id, id)).run();
    else restoreChapter(tx, id);
  });
}

export function deleteFromTrash(db: Db, type: TrashItem["type"], id: string) {
  db.transaction((tx) => {
    find(tx, type, id);
    if (type === "work") deleteWorks(tx, [id]);
    else tx.delete(chapters).where(eq(chapters.id, id)).run();
  });
}

/** Everything that somebody can see there. */
export const emptyTrash = (db: Db, viewer: Viewer) => deleteRemoved(db, { by: viewer });

/** Deletes for good what was removed before a date, or what someone sees. Tells how many things. */
function deleteRemoved(db: Db, { before, by }: { before?: Date; by?: Viewer }): number {
  const limit = before?.getTime() ?? 8.64e15;
  const seen = by ? visible(by) : undefined;
  return db.transaction((tx) => {
    const old = tx
      .select({ id: works.id })
      .from(works)
      .where(and(lt(works.removedAt, new Date(limit)), seen))
      .all();
    deleteWorks(
      tx,
      old.map(({ id }) => id),
    );
    const { changes } = tx.run(sql`delete from chapters where id in (
      select c.id from chapters c join works w on w.id = c.work_id
      where ${removedChapter} and c.removed_at < ${limit} and ${by ? visible(by, sql`w`) : sql`1`})`);
    return old.length + changes;
  });
}

export const purgeTrash = (db: Db, now: Date) =>
  deleteRemoved(db, { before: new Date(now.getTime() - TRASH_DAYS * DAY_MS) });

function find(tx: Transaction, type: TrashItem["type"], id: string) {
  const row =
    type === "work"
      ? tx.get(sql`select 1 from works where id = ${id} and removed_at is not null`)
      : tx.get(
          sql`select 1 from chapters c join works w on w.id = c.work_id where c.id = ${id} and ${removedChapter}`,
        );
  if (!row) throw new Refusal("notFound");
}

function deleteWorks(tx: Transaction, ids: string[]) {
  if (ids.length === 0) return;
  const folders = tx.select().from(linkedFolders).where(inArray(linkedFolders.workId, ids)).all();
  // Otherwise it would come back the next time that the folders are read.
  for (const { path } of folders) ignoreFolder(tx, path);
  tx.delete(works).where(inArray(works.id, ids)).run();
}
