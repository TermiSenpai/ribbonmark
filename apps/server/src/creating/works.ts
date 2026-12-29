import type { Creation, Manuscript, NewWork, WorkInput } from "@app/api-contract";
import { usualReading } from "@app/content";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { libraryFor, type Viewer, visible } from "../accounts/access.ts";
import type { Db, Transaction } from "../db/database.ts";
import { assets, chapters, linkedFolders, works } from "../db/schema.ts";
import { createId } from "../ids.ts";
import { Refusal } from "../refusal.ts";

type Reader = Db | Transaction;

/** A work that is written here. The ones read from a folder only change in their folder. */
export function ownWork(db: Reader, workId: string) {
  const row = db
    .select({ work: works, folder: linkedFolders.path })
    .from(works)
    .leftJoin(linkedFolders, eq(linkedFolders.workId, works.id))
    .where(and(eq(works.id, workId), isNull(works.removedAt)))
    .get();
  if (!row) throw new Refusal("notFound");
  if (row.folder !== null) throw new Refusal("work.linked");
  return row.work;
}

export function ownChapter(db: Reader, chapterId: string) {
  const chapter = db
    .select()
    .from(chapters)
    .where(and(eq(chapters.id, chapterId), isNull(chapters.removedAt)))
    .get();
  if (!chapter) throw new Refusal("notFound");
  ownWork(db, chapter.workId);
  return chapter;
}

/** What came from a file is only read, until someone writes in it. */
const writtenHere = sql`exists (
  select 1 from chapters o where o.work_id = w.id and (
    exists (select 1 from drafts where chapter_id = o.id)
    or exists (select 1 from chapter_snapshots where chapter_id = o.id)))`;

/** The works written here, the last one written first. */
export function listCreations(db: Db, viewer: Viewer): Creation[] {
  const rows = db.all<Omit<Creation, "authors" | "updatedAt"> & { authors: string; updatedAt: number }>(sql`
    select w.id, w.title, w.authors, w.kind, w.cover_asset_id as coverAssetId,
      count(c.id) as chapterCount,
      ifnull(sum(ifnull(d.words, c.words)), 0) as words,
      count(case when c.revision > 0 then 1 end) as published,
      count(d.chapter_id) as pending,
      (select last.id from chapters last left join drafts written on written.chapter_id = last.id
        where last.work_id = w.id and last.removed_at is null
        order by ifnull(written.updated_at, 0) desc, last.sort desc limit 1) as lastChapterId,
      max(w.created_at, ifnull(max(ifnull(d.updated_at, c.created_at)), 0)) as updatedAt
    from works w
    left join chapters c on c.work_id = w.id and c.removed_at is null
    left join drafts d on d.chapter_id = c.id
    where w.removed_at is null and ${visible(viewer, sql`w`)}
      and not exists (select 1 from linked_folders f where f.work_id = w.id)
      and (not exists (select 1 from work_sources s where s.work_id = w.id) or ${writtenHere})
    group by w.id order by updatedAt desc, w.id desc`);
  return rows.map((row) => ({
    ...row,
    authors: JSON.parse(row.authors),
    updatedAt: new Date(row.updatedAt).toISOString(),
  }));
}

export function getManuscript(db: Db, workId: string): Manuscript {
  const { id, coverAssetId, createdAt: _, removedAt: __, ...work } = ownWork(db, workId);
  const rows = db.all<{
    id: string;
    number: string;
    title: string | null;
    words: number;
    revision: number;
    pending: number;
  }>(sql`
    select c.id, c.number, case when d.chapter_id is null then c.title else d.title end as title,
      ifnull(d.words, c.words) as words, c.revision, d.chapter_id is not null as pending
    from chapters c left join drafts d on d.chapter_id = c.id
    where c.work_id = ${workId} and c.removed_at is null order by c.sort`);
  return {
    id,
    work: work as WorkInput,
    coverAssetId,
    chapters: rows.map(({ revision, pending, ...row }) => ({
      ...row,
      published: revision > 0,
      pending: pending === 1,
    })),
  };
}

/** With its first chapter, so that it can be written right away. */
export function createWork(
  db: Db,
  viewer: Viewer,
  { libraryId, ...input }: NewWork,
): { id: string; chapterId: string } {
  const id = createId();
  return db.transaction((tx) => {
    tx.insert(works)
      .values({
        id,
        libraryId: libraryFor(tx, viewer, libraryId),
        ...input,
        ...usualReading(input.kind),
        status: "ongoing",
        synopsis: "",
        genres: [],
        tags: [],
        contentWarnings: [],
        createdAt: new Date(),
      })
      .run();
    return { id, chapterId: insertChapter(tx, id) };
  });
}

export function saveWorkData(db: Db, workId: string, input: WorkInput) {
  ownWork(db, workId);
  db.update(works).set(input).where(eq(works.id, workId)).run();
}

export function saveCover(db: Db, workId: string, assetId: string | null) {
  ownWork(db, workId);
  if (assetId !== null) {
    const asset = db.select().from(assets).where(eq(assets.id, assetId)).get();
    if (asset?.workId !== workId) throw new Refusal("notFound");
    if (!asset.mime.startsWith("image/")) throw new Refusal("file.unsupported");
  }
  db.update(works).set({ coverAssetId: assetId }).where(eq(works.id, workId)).run();
}

/** After another chapter, or at the end. */
export function addChapter(db: Db, workId: string, afterId?: string): { id: string } {
  return db.transaction((tx) => {
    ownWork(tx, workId);
    return { id: insertChapter(tx, workId, afterId) };
  });
}

function insertChapter(tx: Transaction, workId: string, afterId?: string): string {
  const current = chaptersInOrder(tx, workId);
  const index = afterId === undefined ? current.length - 1 : current.findIndex(({ id }) => id === afterId);
  if (afterId !== undefined && index === -1) throw new Refusal("notFound");
  const id = createId();
  // The end keeps the numbers that there are, such as the 10.5 of a work that came from somewhere else.
  const number = Math.floor(current.at(-1)?.sort ?? 0) + 1;
  tx.insert(chapters)
    .values({
      id,
      workId,
      number: String(number),
      sort: number,
      sourceMedia: {},
      warnings: [],
      revision: 0,
      words: 0,
      initial: false,
      createdAt: new Date(),
    })
    .run();
  if (index < current.length - 1) {
    renumber(
      tx,
      [
        ...current.slice(0, index + 1).map((row) => row.id),
        id,
        ...current.slice(index + 1).map((row) => row.id),
      ],
      firstNumber(current),
    );
  }
  return id;
}

export function reorderChapters(db: Db, workId: string, chapterIds: string[]) {
  db.transaction((tx) => {
    ownWork(tx, workId);
    const current = chaptersInOrder(tx, workId);
    const known = new Set(current.map(({ id }) => id));
    const isSame = chapterIds.length === known.size && new Set(chapterIds).size === known.size;
    if (!isSame || !chapterIds.every((id) => known.has(id))) throw new Refusal("request.invalid");
    renumber(tx, chapterIds, firstNumber(current));
  });
}

export function removeChapter(db: Db, chapterId: string) {
  db.transaction((tx) => {
    const { workId } = ownChapter(tx, chapterId);
    const first = firstNumber(chaptersInOrder(tx, workId));
    tx.update(chapters).set({ removedAt: new Date() }).where(eq(chapters.id, chapterId)).run();
    renumber(
      tx,
      chaptersInOrder(tx, workId).map(({ id }) => id),
      first,
    );
  });
}

/** Back to the place it had, before the chapter that took it. */
export function restoreChapter(tx: Transaction, chapterId: string) {
  const chapter = tx.select().from(chapters).where(eq(chapters.id, chapterId)).get()!;
  const others = chaptersInOrder(tx, chapter.workId);
  const first = others.length === 0 ? chapter.sort : Math.min(firstNumber(others), chapter.sort);
  const found = others.findIndex(({ sort }) => sort >= chapter.sort);
  const ids = others.map(({ id }) => id);
  ids.splice(found === -1 ? ids.length : found, 0, chapterId);
  tx.update(chapters).set({ removedAt: null }).where(eq(chapters.id, chapterId)).run();
  renumber(tx, ids, first);
}

type Place = { id: string; sort: number };

export const chaptersInOrder = (tx: Transaction, workId: string): Place[] =>
  tx
    .select({ id: chapters.id, sort: chapters.sort })
    .from(chapters)
    .where(and(eq(chapters.workId, workId), isNull(chapters.removedAt)))
    .orderBy(asc(chapters.sort))
    .all();

/** A work whose first chapter is the 0 has a prologue, and goes on having it. */
const firstNumber = (current: Place[]) => (current[0]?.sort === 0 ? 0 : 1);

export function renumber(tx: Transaction, chapterIds: string[], first: number) {
  chapterIds.forEach((id, index) => {
    const sort = Math.floor(first) + index;
    tx.update(chapters)
      .set({ sort, number: String(sort) })
      .where(eq(chapters.id, id))
      .run();
  });
}
