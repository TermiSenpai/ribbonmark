import type { Duplicate } from "@app/api-contract";
import { inArray, sql } from "drizzle-orm";
import { type Viewer, visible } from "../accounts/access.ts";
import type { Db } from "../db/database.ts";
import { workSources } from "../db/schema.ts";

type Candidate = { title: string | undefined; authors: readonly string[]; files: readonly string[] };

/** The same name, however it was written. */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Tells which works of the library seem to be one that is going to be added. */
export function duplicateFinder(db: Db, viewer: Viewer): (candidate: Candidate) => Duplicate[] {
  type Row = { id: string; title: string; authors: string; coverAssetId: string | null; linked: number };
  const works = db
    .all<Row>(sql`
      select id, title, authors, cover_asset_id as coverAssetId,
        exists (select 1 from linked_folders where work_id = works.id) as linked
      from works where removed_at is null and ${visible(viewer)} order by created_at`)
    .map((row) => {
      const authors: string[] = JSON.parse(row.authors);
      return { ...row, authors, name: plain(row.title), people: authors.map(plain) };
    });

  return ({ title, authors, files }) => {
    const sameFile = new Set(
      files.length === 0
        ? []
        : db
            .select({ workId: workSources.workId })
            .from(workSources)
            .where(inArray(workSources.sha256, [...files]))
            .all()
            .map(({ workId }) => workId),
    );
    const name = plain(title ?? "");
    const people = authors.map(plain);
    const isSame = (work: (typeof works)[number]) =>
      name !== "" &&
      work.name === name &&
      // One that does not say who wrote it may be the same.
      (people.length === 0 || work.people.length === 0 || people.some((one) => work.people.includes(one)));
    return works
      .filter((work) => sameFile.has(work.id) || isSame(work))
      .map((work) => ({
        workId: work.id,
        title: work.title,
        authors: work.authors,
        coverAssetId: work.coverAssetId,
        reason: sameFile.has(work.id) ? ("file" as const) : ("title" as const),
        replaceable: work.linked === 0,
      }))
      .sort((a, b) => a.reason.localeCompare(b.reason));
  };
}
