import type { Role } from "@app/api-contract";
import { and, eq, type SQL, sql } from "drizzle-orm";
import type { Db, Transaction } from "../db/database.ts";
import { assets, chapters, FIRST_LIBRARY, libraries, works } from "../db/schema.ts";
import { Refusal } from "../refusal.ts";

type Reader = Db | Transaction;

/** Whoever is asking, and what they can see. */
export type Viewer = {
  id: string;
  name: string;
  role: Role;
  sessionId: string;
  /** Null for all of them, also the ones that are made later. */
  libraryIds: string[] | null;
  maxAge: number | null;
};

const RANK: Record<Role, number> = { child: 0, reader: 1, editor: 2, admin: 3 };
export const isAtLeast = ({ role }: Pick<Viewer, "role">, wanted: Role) => RANK[role] >= RANK[wanted];

/** What the `id` of an address can be. */
type Thing = "work" | "chapter" | "asset" | "trashed";

/**
 * Who can use a route. Every one of them has to say it:
 *
 * - `anyone`: also without an account.
 * - `person`: with an account. What it gives has to be theirs, or go through `visible`.
 * - `editor`, `admin`: with that role, or more.
 * - `sees`, `edits`: the work that the `id` belongs to. One that cannot be seen does not exist.
 */
export type Access = "anyone" | "person" | "editor" | "admin" | { sees: Thing } | { edits: Thing };

/** The works that someone can see, as a condition for the table of works or for its alias. */
export function visible(viewer: Viewer, table: SQL = sql`${works}`): SQL {
  const conditions = [sql`1`];
  if (viewer.libraryIds !== null) {
    conditions.push(
      sql`${table}.library_id in (select value from json_each(${JSON.stringify(viewer.libraryIds)}))`,
    );
  }
  if (viewer.maxAge !== null) {
    conditions.push(
      sql`${table}.age_rating glob '[0-9]*' and cast(${table}.age_rating as integer) <= ${viewer.maxAge}`,
    );
  }
  return sql`(${sql.join(conditions, sql` and `)})`;
}

/** The only place where it is decided. Throws when it cannot be. */
export function check(db: Reader, access: Access, viewer: Viewer | null, params: Record<string, string>) {
  if (access === "anyone") return;
  if (!viewer) throw new Refusal("account.required");
  if (access === "person") return;
  if (access === "editor" || access === "admin") {
    if (!isAtLeast(viewer, access)) throw new Refusal("account.forbidden");
    return;
  }
  const [thing, edits] = "edits" in access ? [access.edits, true] : [access.sees, false];
  const workId = workOf(db, thing, params);
  if (workId === undefined) throw new Refusal("notFound");
  if (edits) mustEdit(db, viewer, workId);
  else mustSee(db, viewer, workId);
}

export function mustSee(db: Reader, viewer: Viewer, workId: string) {
  const work = db
    .select({ removedAt: works.removedAt })
    .from(works)
    .where(and(eq(works.id, workId), visible(viewer)))
    .get();
  // What is in the trash is only for whoever can take it out.
  if (!work || (work.removedAt !== null && !isAtLeast(viewer, "editor"))) throw new Refusal("notFound");
}

export function mustEdit(db: Reader, viewer: Viewer, workId: string) {
  mustSee(db, viewer, workId);
  if (!isAtLeast(viewer, "editor")) throw new Refusal("account.forbidden");
}

/** For the notes and the readings, which say their chapter inside. */
export function mustSeeChapter(db: Reader, viewer: Viewer, chapterId: string) {
  check(db, { sees: "chapter" }, viewer, { id: chapterId });
}

/** The library for something new: the one that was asked for, or the first that they have. */
export function libraryFor(db: Reader, viewer: Viewer, wanted?: string): string {
  if (!isAtLeast(viewer, "editor")) throw new Refusal("account.forbidden");
  const all = db.select({ id: libraries.id }).from(libraries).orderBy(libraries.createdAt).all();
  const own = all.map(({ id }) => id).filter((id) => viewer.libraryIds?.includes(id) ?? true);
  if (wanted !== undefined) {
    if (!own.includes(wanted)) throw new Refusal("notFound");
    return wanted;
  }
  const id = own.includes(FIRST_LIBRARY) ? FIRST_LIBRARY : own[0];
  if (id === undefined) throw new Refusal("account.forbidden");
  return id;
}

function workOf(db: Reader, thing: Thing, { id = "", type }: Record<string, string>) {
  const ofChapter = () =>
    db.select({ workId: chapters.workId }).from(chapters).where(eq(chapters.id, id)).get()?.workId;
  if (thing === "chapter") return ofChapter();
  if (thing === "trashed") return type === "work" ? id : ofChapter();
  if (thing === "asset")
    return db.select({ workId: assets.workId }).from(assets).where(eq(assets.id, id)).get()?.workId;
  return id;
}
