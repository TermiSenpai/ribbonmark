import { createHash } from "node:crypto";
import type { Annotation, AnnotationInput } from "@app/api-contract";
import { type ContentDocument, resolveAnchor } from "@app/content";
import { and, asc, eq, isNull } from "drizzle-orm";
import { type Viewer, visible } from "./accounts/access.ts";
import { isLastChange } from "./changes.ts";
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
/** The date is how a device recognises its own changes, so a clock that is only a little ahead is left as it is. */
const CLOCK_ERROR_MS = 60_000;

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
    const updatedAt = new Date(Math.min(Date.parse(input.updatedAt), Date.now() + CLOCK_ERROR_MS));
    if (!isLastChange(tx, userId, `note:${id}`, updatedAt) && !current) return true;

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
    const isOld = current !== undefined && current.updatedAt > updatedAt;
    if (current && isOtherText(current, input)) {
      const { id: _, userId: __, ...before } = current;
      const lost = isOld ? values : before;
      const copy = copyId(id, lost.note);
      if (isLastChange(tx, userId, `note:${copy}`, lost.updatedAt))
        tx.insert(annotations)
          .values({ id: copy, userId, ...lost })
          .onConflictDoNothing()
          .run();
    }
    if (isOld) return true;
    tx.insert(annotations)
      .values({ id, userId, ...values })
      .onConflictDoUpdate({ target: annotations.id, set: values })
      .run();
    return true;
  });
}

/** Each device wrote something else in the same note, without having seen what the other one wrote. */
function isOtherText(current: { note: string; updatedAt: Date }, { note, knows }: AnnotationInput) {
  if (!knows || current.note === "" || note === "" || current.note === note) return false;
  return !knows.some((date) => Date.parse(date) === current.updatedAt.getTime());
}

/** The same one each time, so that sending the note again does not make another copy. */
function copyId(id: string, note: string) {
  const hash = createHash("sha256").update(`${id}\n${note}`).digest("hex");
  return hash.replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, "$1-$2-4$3-8$4-$5");
}

/** A later change stays. */
export function deleteAnnotation(db: Db, userId: string, id: string, at = new Date()) {
  db.transaction((tx) => {
    if (!isLastChange(tx, userId, `note:${id}`, at)) return;
    tx.delete(annotations)
      .where(and(eq(annotations.id, id), eq(annotations.userId, userId)))
      .run();
  });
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
