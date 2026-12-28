import type { AlbumItem } from "@app/api-contract";
import {
  allBlocks,
  type Block,
  blockStarts,
  blockText,
  type ContentDocument,
  countPages,
  type Media,
  pictureText,
  textBlocks,
} from "@app/content";
import { and, eq, gt, inArray } from "drizzle-orm";
import type { Db, Transaction } from "../db/database.ts";
import { assets, chapterMedia, chapterRevisions, chapters, searchBlocks } from "../db/schema.ts";

type ChapterText = { id: string; title: string | null; revision: number; document: ContentDocument };

/** Takes the text and the media of a chapter out of its document, to search and list them. */
export function indexChapter(tx: Transaction, { id, title, revision, document }: ChapterText) {
  const starts = blockStarts(document);
  const at = (block: Block) => ({ blockId: block.id, progress: starts.get(block.id) ?? 0 });

  tx.delete(searchBlocks).where(eq(searchBlocks.chapterId, id)).run();
  const texts = textBlocks(document).map((block) => ({
    ...at(block),
    type: block.type as string,
    title: "",
    text: blockText(block),
  }));
  const pages = allBlocks(document).map((block) => ({
    ...at(block),
    type: "picture",
    title: "",
    text: pictureText(block),
  }));
  texts.push(...pages);
  if (title) texts.unshift({ blockId: "", progress: 0, type: "title", title, text: "" });
  for (const row of texts) {
    if ((row.title + row.text).trim()) {
      tx.insert(searchBlocks)
        .values({ chapterId: id, ...row })
        .run();
    }
  }

  tx.delete(chapterMedia).where(eq(chapterMedia.chapterId, id)).run();
  const media = allBlocks(document).flatMap((block) =>
    (block.type === "media" ? [block.media] : block.type === "gallery" ? block.items : []).map((item) => ({
      ...at(block),
      item,
    })),
  );
  // Without its file, a media still has the path that was written in the text.
  const isStored = ({ src }: Media) =>
    tx.select({ id: assets.id }).from(assets).where(eq(assets.id, src)).get() !== undefined;
  media.forEach(({ item, ...place }, position) => {
    if (!isStored(item)) return;
    tx.insert(chapterMedia)
      .values({ chapterId: id, position, ...place, ...describe(item) })
      .run();
  });
  tx.update(chapters)
    .set({ indexedRevision: revision, pages: countPages(document) })
    .where(eq(chapters.id, id))
    .run();
}

const describe = (item: Media) => ({
  kind: kindOf(item),
  assetId: item.src,
  posterId: item.kind === "video" ? (item.poster ?? null) : null,
  title: item.caption ?? item.alt,
  width: item.kind === "audio" ? null : (item.width ?? null),
  height: item.kind === "audio" ? null : (item.height ?? null),
  spoiler: item.spoiler ?? false,
});

const kindOf = (item: Media): AlbumItem["kind"] =>
  item.kind === "image" && item.animated ? "animation" : item.kind;

/** Writing to disk takes longer than indexing: a few chapters go at once. */
const TOGETHER = 10;

/** Chapters read by a version of the app that did not index them, or saved right before stopping. */
export function indexPending(db: Db) {
  const pending = pendingChapters(db);
  for (let start = 0; start < pending.length; start += TOGETHER) {
    indexAgain(db, pending.slice(start, start + TOGETHER));
  }
}

/** The ones of a work that was just saved, letting the server attend others between them. */
export async function indexWork(db: Db, workId: string, signal: AbortSignal) {
  const pending = pendingChapters(db, workId);
  for (let start = 0; start < pending.length; start += TOGETHER) {
    signal.throwIfAborted();
    indexAgain(db, pending.slice(start, start + TOGETHER));
    await new Promise(setImmediate);
  }
}

const pendingChapters = (db: Db, workId?: string): string[] =>
  db
    .select({ id: chapters.id })
    .from(chapters)
    .where(
      and(
        gt(chapters.revision, chapters.indexedRevision),
        workId === undefined ? undefined : eq(chapters.workId, workId),
      ),
    )
    .all()
    .map(({ id }) => id);

function indexAgain(db: Db, chapterIds: readonly string[]) {
  db.transaction((tx) => {
    const rows = tx
      .select({
        id: chapters.id,
        title: chapters.title,
        revision: chapters.revision,
        document: chapterRevisions.document,
      })
      .from(chapters)
      .innerJoin(
        chapterRevisions,
        and(eq(chapterRevisions.chapterId, chapters.id), eq(chapterRevisions.revision, chapters.revision)),
      )
      .where(inArray(chapters.id, [...chapterIds]))
      .all();
    for (const row of rows) indexChapter(tx, row);
  });
}
