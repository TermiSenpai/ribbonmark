import type { Annotation, AnnotationInput } from "@app/api-contract";
import { type ContentDocument, resolveAnchor } from "@app/content";
import { and, asc, eq, isNull } from "drizzle-orm";
import { type Viewer, visible } from "./accounts/access.ts";
import type { Db, Transaction } from "./db/database.ts";
import { annotations, chapterRevisions, chapters, works } from "./db/schema.ts";

export function listAnnotations(db: Db, viewer: Viewer, workId?: string): Annotation[] {
  return db
    .select({ annotation: annotations, chapter: chapters, workTitle: works.title })
    .from(annotations)
    .innerJoin(chapters, eq(chapters.id, annotations.chapterId))
    .innerJoin(works, eq(works.id, chapters.workId))
    .where(
      and(
        eq(annotations.userId, viewer.id),
        isNull(works.removedAt),
        visible(viewer),
        workId === undefined ? undefined : eq(works.id, workId),
      ),
    )
    .orderBy(asc(works.createdAt), asc(chapters.sort))
    .all()
    .sort((a, b) =>
      a.chapter.id === b.chapter.id ? a.annotation.anchor.progress - b.annotation.anchor.progress : 0,
    )
    .map(({ annotation: { userId: _, ...annotation }, chapter, workTitle }) => ({
      ...annotation,
      createdAt: annotation.createdAt.toISOString(),
      updatedAt: annotation.updatedAt.toISOString(),
      workId: chapter.workId,
      workTitle,
      chapterNumber: chapter.number,
      chapterTitle: chapter.title,
      chapterAvailable: chapter.removedAt === null,
    }));
}

/** False when there is no such chapter, or the annotation belongs to someone else. */
export function saveAnnotation(db: Db, userId: string, id: string, input: AnnotationInput): boolean {
  return db.transaction((tx) => {
    const current = tx.select().from(annotations).where(eq(annotations.id, id)).get();
    if (current && current.userId !== userId) return false;
    const chapter = tx
      .select({ revision: chapters.revision, document: chapterRevisions.document })
      .from(chapters)
      .innerJoin(
        chapterRevisions,
        and(eq(chapterRevisions.chapterId, chapters.id), eq(chapterRevisions.revision, chapters.revision)),
      )
      .where(eq(chapters.id, input.chapterId))
      .get();
    if (!chapter) return false;
    const updatedAt = new Date(Math.min(Date.parse(input.updatedAt), Date.now()));
    if (current && current.updatedAt > updatedAt) return true;

    const { chapterId, kind, color, note } = input;
    // It may have been written while the author was saving a new version.
    const isCurrent = input.anchor.contentRevision === chapter.revision;
    const anchor = isCurrent ? input.anchor : resolveAnchor(chapter.document, chapter.revision, input.anchor);
    const values = {
      chapterId,
      kind,
      color,
      note,
      anchor: anchor ?? input.anchor,
      located: anchor !== null,
      createdAt: new Date(input.createdAt),
      updatedAt,
    };
    tx.insert(annotations)
      .values({ id, userId, ...values })
      .onConflictDoUpdate({ target: annotations.id, set: values })
      .run();
    return true;
  });
}

export function deleteAnnotation(db: Db, userId: string, id: string) {
  db.delete(annotations)
    .where(and(eq(annotations.id, id), eq(annotations.userId, userId)))
    .run();
}

/** Takes every note of a chapter to its place in the new text. The ones left without a place keep their text. */
export function relocateAnnotations(
  tx: Transaction,
  chapterId: string,
  revision: number,
  document: ContentDocument,
) {
  for (const { id, anchor } of tx
    .select()
    .from(annotations)
    .where(eq(annotations.chapterId, chapterId))
    .all()) {
    const found = resolveAnchor(document, revision, anchor);
    tx.update(annotations)
      .set(found ? { anchor: found, located: true } : { located: false })
      .where(eq(annotations.id, id))
      .run();
  }
}
