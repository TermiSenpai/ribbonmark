import type { Draft, DraftInput, DraftSaved, HistoryEntry, HistoryText, Warning } from "@app/api-contract";
import { type ContentDocument, countWords, withoutEmptyLines } from "@app/content";
import { narratorOf } from "@app/importers";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { relocateAnnotations } from "../annotations.ts";
import type { Db, Transaction } from "../db/database.ts";
import { chapterRevisions, chapterSnapshots, chapters, drafts, works } from "../db/schema.ts";
import { createId } from "../ids.ts";
import { indexChapter } from "../library/chapter-index.ts";
import { Refusal } from "../refusal.ts";
import { ownChapter, ownWork } from "./works.ts";

/** While someone writes, a copy of what there was is kept every so often. */
const SNAPSHOT_EVERY_MS = 10 * 60_000;
const MAX_SNAPSHOTS = 50;

const emptyDocument: ContentDocument = { version: 1, blocks: [], footnotes: [] };

export function getDraft(db: Db, chapterId: string): Draft {
  const chapter = ownChapter(db, chapterId);
  const draft = db.select().from(drafts).where(eq(drafts.chapterId, chapterId)).get();
  const written = draft ?? { title: chapter.title, document: publishedText(db, chapter) };
  return {
    chapterId,
    workId: chapter.workId,
    title: written.title,
    document: written.document,
    version: chapter.draftVersion,
    savedAt: draft?.updatedAt.toISOString() ?? null,
    published: chapter.revision > 0,
  };
}

export function saveDraft(db: Db, chapterId: string, input: DraftInput): DraftSaved {
  return db.transaction((tx) => {
    const chapter = ownChapter(tx, chapterId);
    if (chapter.draftVersion !== input.baseVersion && !input.force) throw new Refusal("draft.conflict");
    const previous = tx.select().from(drafts).where(eq(drafts.chapterId, chapterId)).get();
    if (previous) keepSnapshot(tx, previous, Boolean(input.force || input.keepPrevious));
    const updatedAt = after(previous?.updatedAt ?? lastPublished(tx, chapterId));
    const values = {
      title: input.title?.trim() || null,
      document: input.document,
      words: countWords(input.document),
      updatedAt,
    };
    tx.insert(drafts)
      .values({ chapterId, ...values })
      .onConflictDoUpdate({ target: drafts.chapterId, set: values })
      .run();
    const version = nextVersion(tx, chapter);
    return { version, savedAt: updatedAt.toISOString() };
  });
}

/** Goes back to what is published. What is thrown away can still be found in the history. */
export function discardDraft(db: Db, chapterId: string) {
  db.transaction((tx) => {
    setDraftAside(tx, ownChapter(tx, chapterId));
  });
}

export function publishChapter(db: Db, chapterId: string, version: number): { version: number } {
  return db.transaction((tx) => {
    const chapter = ownChapter(tx, chapterId);
    if (chapter.draftVersion !== version) throw new Refusal("draft.conflict");
    return { version: publish(tx, chapter, !hasPublished(tx, chapter.workId)) };
  });
}

/** Every chapter with changes, at once: either all of them come out or none. */
export function publishWork(db: Db, workId: string): { published: number } {
  return db.transaction((tx) => {
    ownWork(tx, workId);
    const isFirst = !hasPublished(tx, workId);
    const pending = tx
      .select({ chapter: chapters })
      .from(chapters)
      .innerJoin(drafts, eq(drafts.chapterId, chapters.id))
      .where(and(eq(chapters.workId, workId), isNull(chapters.removedAt)))
      .orderBy(asc(chapters.sort))
      .all();
    for (const { chapter } of pending) publish(tx, chapter, isFirst);
    return { published: pending.length };
  });
}

type ChapterRow = typeof chapters.$inferSelect;

function publish(tx: Transaction, chapter: ChapterRow, isFirstOfWork: boolean): number {
  const draft = tx.select().from(drafts).where(eq(drafts.chapterId, chapter.id)).get();
  if (!draft && chapter.revision > 0) return chapter.draftVersion;

  const title = draft?.title ?? null;
  const document = withoutEmptyLines(draft?.document ?? emptyDocument);
  const now = after(draft?.updatedAt);
  addRevision(tx, chapter, { title, document, now, isFirstOfWork });
  indexChapter(tx, { id: chapter.id, title, revision: chapter.revision + 1, document });
  tx.delete(drafts).where(eq(drafts.chapterId, chapter.id)).run();
  return nextVersion(tx, chapter);
}

type NewText = {
  title: string | null;
  document: ContentDocument;
  now: Date;
  /** Nothing of the work could be read until now. */
  isFirstOfWork: boolean;
  warnings?: Warning[];
};

/** The text that will be read from now on. It still has to be indexed. */
export function addRevision(
  tx: Transaction,
  chapter: Pick<ChapterRow, "id" | "workId" | "revision">,
  { title, document, now, isFirstOfWork, warnings = [] }: NewText,
) {
  const revision = chapter.revision + 1;
  tx.insert(chapterRevisions)
    .values({ chapterId: chapter.id, revision, title, document, createdAt: now })
    .run();
  tx.update(chapters)
    .set({
      title,
      revision,
      narrator: narratorOf(document),
      words: countWords(document),
      warnings,
      ...(chapter.revision === 0 ? { createdAt: now, initial: isFirstOfWork } : {}),
    })
    .where(eq(chapters.id, chapter.id))
    .run();
  // For its readers, the work begins when there is something to read.
  if (isFirstOfWork) tx.update(works).set({ createdAt: now }).where(eq(works.id, chapter.workId)).run();
  relocateAnnotations(tx, chapter.id, revision, document);
}

/** Takes away what was being written, which can still be found in the history. */
export function setDraftAside(tx: Transaction, chapter: ChapterRow) {
  const draft = tx.select().from(drafts).where(eq(drafts.chapterId, chapter.id)).get();
  if (!draft) return;
  keepSnapshot(tx, draft, true);
  tx.delete(drafts).where(eq(drafts.chapterId, chapter.id)).run();
  nextVersion(tx, chapter);
}

/** What was published and what was being written, the last one first. */
export function getHistory(db: Db, chapterId: string): HistoryEntry[] {
  ownChapter(db, chapterId);
  const published = db
    .select()
    .from(chapterRevisions)
    .where(eq(chapterRevisions.chapterId, chapterId))
    .all()
    .map((row) => ({
      id: `revision:${row.revision}`,
      kind: "published" as const,
      words: countWords(row.document),
      createdAt: row.createdAt.toISOString(),
    }));
  const saved = db
    .select()
    .from(chapterSnapshots)
    .where(eq(chapterSnapshots.chapterId, chapterId))
    .all()
    .map((row) => ({
      id: `saved:${row.id}`,
      kind: "saved" as const,
      words: row.words,
      createdAt: row.createdAt.toISOString(),
    }));
  return [...published, ...saved].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getHistoryText(db: Db, chapterId: string, entryId: string): HistoryText {
  ownChapter(db, chapterId);
  const [kind, key = ""] = entryId.split(":");
  const row =
    kind === "revision"
      ? db
          .select()
          .from(chapterRevisions)
          .where(and(eq(chapterRevisions.chapterId, chapterId), eq(chapterRevisions.revision, Number(key))))
          .get()
      : db
          .select()
          .from(chapterSnapshots)
          .where(and(eq(chapterSnapshots.chapterId, chapterId), eq(chapterSnapshots.id, key)))
          .get();
  if (!row) throw new Refusal("notFound");
  return { title: row.title, document: row.document };
}

function publishedText(db: Db, { id, revision }: ChapterRow): ContentDocument {
  const row = db
    .select({ document: chapterRevisions.document })
    .from(chapterRevisions)
    .where(and(eq(chapterRevisions.chapterId, id), eq(chapterRevisions.revision, revision)))
    .get();
  return row?.document ?? emptyDocument;
}

function keepSnapshot(tx: Transaction, draft: typeof drafts.$inferSelect, always: boolean) {
  const { chapterId, title, document, words, updatedAt } = draft;
  const kept = tx
    .select({ id: chapterSnapshots.id, createdAt: chapterSnapshots.createdAt })
    .from(chapterSnapshots)
    .where(eq(chapterSnapshots.chapterId, chapterId))
    .orderBy(desc(chapterSnapshots.createdAt))
    .all();
  const [last] = kept;
  if (!always && last && Date.now() - last.createdAt.getTime() < SNAPSHOT_EVERY_MS) return;
  tx.insert(chapterSnapshots)
    .values({ id: createId(), chapterId, title, document, words, createdAt: updatedAt })
    .run();
  const old = kept.slice(MAX_SNAPSHOTS - 1).map(({ id }) => id);
  if (old.length > 0) tx.delete(chapterSnapshots).where(inArray(chapterSnapshots.id, old)).run();
}

function nextVersion(tx: Transaction, { id, draftVersion }: ChapterRow): number {
  const version = draftVersion + 1;
  tx.update(chapters).set({ draftVersion: version }).where(eq(chapters.id, id)).run();
  return version;
}

export const hasPublished = (tx: Transaction, workId: string) =>
  tx
    .select({ revision: chapters.revision })
    .from(chapters)
    .where(eq(chapters.workId, workId))
    .all()
    .some(({ revision }) => revision > 0);

const lastPublished = (tx: Transaction, chapterId: string) =>
  tx
    .select({ createdAt: chapterRevisions.createdAt })
    .from(chapterRevisions)
    .where(eq(chapterRevisions.chapterId, chapterId))
    .orderBy(desc(chapterRevisions.revision))
    .limit(1)
    .get()?.createdAt;

/** Now, but never before what it replaces: the clock of a computer can be put back. */
const after = (previous: Date | undefined) => new Date(Math.max(Date.now(), (previous?.getTime() ?? 0) + 1));
