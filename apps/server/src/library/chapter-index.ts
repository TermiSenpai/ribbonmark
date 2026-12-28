import type { AlbumItem } from "@app/api-contract";
import {
  allBlocks,
  type Block,
  blockStarts,
  blockText,
  type ContentDocument,
  type Media,
  textBlocks,
} from "@app/content";
import { and, eq, gt } from "drizzle-orm";
import type { Db } from "../db/database.ts";
import { assets, chapterMedia, chapterRevisions, chapters, searchBlocks } from "../db/schema.ts";

type Transaction = Parameters<Parameters<Db["transaction"]>[0]>[0];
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
  tx.update(chapters).set({ indexedRevision: revision }).where(eq(chapters.id, id)).run();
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

/** Chapters read by a version of the app that did not index them. */
export function indexPending(db: Db) {
  const pending = db
    .select({ id: chapters.id })
    .from(chapters)
    .where(gt(chapters.revision, chapters.indexedRevision))
    .all();
  for (const { id } of pending) {
    db.transaction((tx) => {
      const row = tx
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
        .where(eq(chapters.id, id))
        .get();
      if (row) indexChapter(tx, row);
    });
  }
}
