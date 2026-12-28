import { type ContentDocument, mapMedia } from "@app/content";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "../db/database.ts";
import { annotations, assets, chapterRevisions, chapters, readingPositions, works } from "../db/schema.ts";
import { createId } from "../ids.ts";
import { indexChapter } from "../library/chapter-index.ts";
import { Refusal } from "../refusal.ts";

/**
 * A work of its own with the text that can be read now, to write in it. Whoever copies it takes along their
 * place and their notes: blocks and revisions keep their numbers, so both are still valid.
 */
export function copyWork(db: Db, userId: string, workId: string, title: string): { id: string } {
  return db.transaction((tx) => {
    const original = tx
      .select()
      .from(works)
      .where(and(eq(works.id, workId), isNull(works.removedAt)))
      .get();
    if (!original) throw new Refusal("notFound");
    const id = createId();
    const createdAt = new Date();
    tx.insert(works)
      .values({ ...original, id, title, coverAssetId: null, createdAt })
      .run();

    const known = new Map(
      tx
        .select()
        .from(assets)
        .where(eq(assets.workId, workId))
        .all()
        .map((asset) => [asset.id, asset]),
    );
    const copied = new Map<string, string>();
    /** The file itself is not copied again: it is kept once for all the works. */
    const copyAsset = (assetId: string): string => {
      const asset = known.get(assetId);
      if (!asset) return assetId;
      const done = copied.get(assetId);
      if (done) return done;
      const next = createId();
      tx.insert(assets)
        .values({ ...asset, id: next, workId: id, createdAt })
        .run();
      copied.set(assetId, next);
      return next;
    };
    const withCopies = (document: ContentDocument) =>
      mapMedia(document, (media) => ({
        ...media,
        src: copyAsset(media.src),
        ...(media.kind === "video" && media.poster ? { poster: copyAsset(media.poster) } : {}),
        ...(media.kind === "video" && media.captions ? { captions: copyAsset(media.captions) } : {}),
      }));

    if (original.coverAssetId) {
      tx.update(works)
        .set({ coverAssetId: copyAsset(original.coverAssetId) })
        .where(eq(works.id, id))
        .run();
    }

    const rows = tx
      .select({ chapter: chapters, document: chapterRevisions.document })
      .from(chapters)
      .innerJoin(
        chapterRevisions,
        and(eq(chapterRevisions.chapterId, chapters.id), eq(chapterRevisions.revision, chapters.revision)),
      )
      .where(and(eq(chapters.workId, workId), isNull(chapters.removedAt)))
      .orderBy(asc(chapters.sort))
      .all();
    const chapterIds = new Map<string, string>();
    for (const { chapter, document: before } of rows) {
      const chapterId = createId();
      chapterIds.set(chapter.id, chapterId);
      const { number, sort, title: chapterTitle, narrator, revision, words, pages } = chapter;
      const document = withCopies(before);
      tx.insert(chapters)
        .values({
          id: chapterId,
          workId: id,
          number,
          sort,
          title: chapterTitle,
          narrator,
          revision,
          words,
          pages,
          sourceMedia: {},
          warnings: [],
          initial: true,
          createdAt,
        })
        .run();
      tx.insert(chapterRevisions)
        .values({ chapterId, revision, title: chapterTitle, document, createdAt })
        .run();
      indexChapter(tx, { id: chapterId, title: chapterTitle, revision, document });
    }

    const originals = [...chapterIds.keys()];
    const positions = tx
      .select()
      .from(readingPositions)
      .where(and(eq(readingPositions.userId, userId), inArray(readingPositions.chapterId, originals)))
      .all();
    for (const position of positions) {
      const chapterId = chapterIds.get(position.chapterId)!;
      const locator = { ...position.locator, chapterId };
      tx.insert(readingPositions)
        .values({ ...position, chapterId, locator })
        .run();
    }
    const notes = tx
      .select()
      .from(annotations)
      .where(and(eq(annotations.userId, userId), inArray(annotations.chapterId, originals)))
      .all();
    for (const note of notes) {
      tx.insert(annotations)
        .values({ ...note, id: createId(), chapterId: chapterIds.get(note.chapterId)! })
        .run();
    }
    return { id };
  });
}
