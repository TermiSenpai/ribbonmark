import type { SearchResult } from "@app/api-contract";
import { sql } from "drizzle-orm";
import { type Viewer, visible } from "../accounts/access.ts";
import type { Db } from "../db/database.ts";

const MAX_CHAPTERS = 8;
const MAX_PASSAGES = 40;
/** A very common word is not compared in all its thousands of places: any of them is as good. */
const CANDIDATES = 2000;
const BEFORE = 60;
const AFTER = 110;
/** They cannot be written, so they never appear in a text. */
const [OPEN, CLOSE] = ["\u0001", "\u0002"];

type Row = {
  workId: string;
  workTitle: string;
  chapterId: string;
  chapterNumber: string;
  chapterTitle: string | null;
  blockId: string;
  marked: string;
  relevance: number;
};

/** Looks for the words in any order, or together if they are between quotes. Accents and capitals do not count. */
export function searchText(db: Db, viewer: Viewer, query: string, withinRead: boolean): SearchResult {
  const match = toMatch(query);
  if (!match) return { chapters: [], passages: [] };
  const rows = (column: "title" | "text", limit: number) =>
    db.all<Row>(sql`
      select * from (
        select w.id as workId, w.title as workTitle, c.id as chapterId, c.number as chapterNumber,
          c.title as chapterTitle, b.block_id as blockId, rank as relevance,
          highlight(search_index, 1, ${OPEN}, ${CLOSE}) as marked
        from search_index
        join search_blocks b on b.id = search_index.rowid
        join chapters c on c.id = b.chapter_id
        join works w on w.id = c.work_id
        left join reading_positions p on p.chapter_id = c.id and p.user_id = ${viewer.id}
        where search_index match ${`${column} : (${match})`} and c.removed_at is null and w.removed_at is null
          and ${visible(viewer, sql`w`)}
          and (${withinRead ? 0 : 1} or p.finished_at is not null
            or b.progress < json_extract(p.locator, '$.chapterProgress'))
        limit ${CANDIDATES}
      ) order by relevance limit ${limit}`);
  return {
    chapters: rows("title", MAX_CHAPTERS).map(
      ({ blockId: _, marked: __, relevance: ___, ...chapter }) => chapter,
    ),
    passages: rows("text", MAX_PASSAGES).map(({ marked, relevance: _, ...row }) => ({
      ...row,
      ...around(marked),
    })),
  };
}

/** Every sign of the query language goes inside quotes, so it is searched as text. */
function toMatch(query: string): string {
  const terms: string[] = [];
  for (const [, phrase, word] of query.matchAll(/"([^"]*)"|([\p{L}\p{N}\p{M}]+)/gu)) {
    const words = (phrase ?? word ?? "").match(/[\p{L}\p{N}\p{M}]+/gu);
    if (words) terms.push(`"${words.join(" ")}"${phrase === undefined ? "*" : ""}`);
  }
  return terms.join(" ");
}

function around(marked: string) {
  const offset = marked.indexOf(OPEN);
  const end = marked.indexOf(CLOSE);
  const plain = (text: string) => text.replaceAll(OPEN, "").replaceAll(CLOSE, "");
  const before = marked.slice(0, offset);
  const after = plain(marked.slice(end + 1));
  return {
    offset,
    before: before.length > BEFORE ? `…${before.slice(-BEFORE).replace(/^\S*\s+/, "")}` : before,
    match: marked.slice(offset + 1, end),
    after: after.length > AFTER ? `${after.slice(0, AFTER).replace(/\s+\S*$/, "")}…` : after,
  };
}
