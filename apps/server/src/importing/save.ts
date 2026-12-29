import type { Readable } from "node:stream";
import type { ImportSummary, Warning, WorkInput } from "@app/api-contract";
import {
  type ContentDocument,
  countWords,
  documentMedia,
  type Media,
  mapMedia,
  reconcileIds,
} from "@app/content";
import { type ImportedChapter, type ImportWarning, narratorOf, withKnownMedia } from "@app/importers";
import { and, asc, eq, isNull } from "drizzle-orm";
import { addRevision, hasPublished, setDraftAside } from "../creating/drafts.ts";
import { chaptersInOrder, ownWork, renumber } from "../creating/works.ts";
import type { Db, Transaction } from "../db/database.ts";
import { assets, chapterRevisions, chapters, workSources, works } from "../db/schema.ts";
import { createId } from "../ids.ts";
import { type AssetStore, addAsset, type StoredFile } from "../library/asset-store.ts";
import { Refusal } from "../refusal.ts";
import { pairChapters } from "./pairing.ts";

export type SourceFile = Pick<typeof workSources.$inferInsert, "name" | "format" | "sha256" | "size">;

/** Everything that a work needs, with its files already in their place. Media are named by their key. */
export type PreparedWork = {
  /** For a new work. Without it, the first one. */
  libraryId?: string | undefined;
  target: { type: "new" } | { type: "add"; workId: string } | { type: "replace"; workId: string };
  /** Null leaves the data of the work, and its cover, as they are. */
  work: WorkInput | null;
  cover: StoredFile | null;
  first: number;
  chapters: ImportedChapter[];
  media: Map<string, StoredFile>;
  sources: SourceFile[];
};

/** Copies the media of some chapters. The ones that cannot be shown are not in the result. */
export async function storeMedia(
  store: AssetStore,
  keys: Iterable<string>,
  open: (key: string) => Promise<Readable | null>,
  limit: number,
  onStored: () => void,
): Promise<Map<string, StoredFile>> {
  const stored = new Map<string, StoredFile>();
  for (const key of keys) {
    const file = await open(key).catch(() => null);
    if (file) {
      try {
        stored.set(key, await store.put(file, limit));
      } catch (error) {
        // Damaged inside its ZIP, or something that is not what its name says.
        if (isDiskError(error)) throw error;
      }
    }
    onStored();
  }
  return stored;
}

const isDiskError = (error: unknown) =>
  /^(?:ENOSPC|EACCES|EPERM|EROFS|EMFILE|EIO|EDQUOT)$/.test((error as NodeJS.ErrnoException).code ?? "");

/** Every file that a chapter needs, by its key. */
export function* mediaKeys(document: ContentDocument): Generator<string> {
  for (const media of documentMedia(document)) {
    yield media.src;
    if (media.kind === "video") {
      if (media.poster) yield media.poster;
      if (media.captions) yield media.captions;
    }
  }
}

/** All of it or nothing. What is saved still has to be indexed. */
export function saveWork(
  db: Db,
  prepared: PreparedWork,
  onSaved: (tx: Transaction, work: ImportSummary["works"][number]) => void,
) {
  db.transaction((tx) => {
    const { libraryId, target, work: data, cover, sources } = prepared;
    const now = new Date();
    const workId = target.type === "new" ? createId() : ownWork(tx, target.workId).id;
    if (target.type === "new") {
      if (!data) throw new Refusal("request.invalid");
      tx.insert(works)
        .values({ id: workId, libraryId, ...data, createdAt: now })
        .run();
    } else if (data) tx.update(works).set(data).where(eq(works.id, workId)).run();
    if (data) {
      const coverAssetId = cover ? addAsset(tx, workId, createId(), cover) : null;
      tx.update(works).set({ coverAssetId }).where(eq(works.id, workId)).run();
    }

    const texts = withAssets(tx, workId, prepared);
    let firstAdded: string | undefined;
    if (target.type === "replace") replaceChapters(tx, workId, texts, prepared.first, now);
    else if (target.type === "new") appendChapters(tx, workId, texts, prepared.first, now);
    else [firstAdded] = appendChapters(tx, workId, texts, null, now);

    for (const source of sources) {
      tx.insert(workSources)
        .values({ id: createId(), workId, ...source, createdAt: now })
        .run();
    }
    const { title } = tx.select({ title: works.title }).from(works).where(eq(works.id, workId)).get()!;
    onSaved(tx, {
      id: workId,
      title,
      chapters: texts.length,
      ...(firstAdded ? { firstAdded } : {}),
    });
  });
}

type NewChapter = ImportedChapter & { warnings: Warning[] };

/** Gives the files to the work, and puts their ids in the text instead of their keys. */
function withAssets(tx: Transaction, workId: string, { chapters: texts, media }: PreparedWork): NewChapter[] {
  const known = new Map(
    tx
      .select({ id: assets.id, sha256: assets.sha256 })
      .from(assets)
      .where(eq(assets.workId, workId))
      .all()
      .map(({ id, sha256 }) => [sha256, id]),
  );
  const ids = new Map<string, string>();
  const idOf = (key: string): string => {
    const done = ids.get(key);
    if (done) return done;
    const file = media.get(key)!;
    const id = known.get(file.sha256) ?? addAsset(tx, workId, createId(), file);
    known.set(file.sha256, id);
    ids.set(key, id);
    return id;
  };
  const isKind = (key: string | undefined, kind: StoredFile["kind"]): key is string =>
    key !== undefined && media.get(key)?.kind === kind;

  return texts.map(({ title, document }) => {
    const kinds = new Map(documentMedia(document).map(({ src, kind }) => [src, kind]));
    const warnings: ImportWarning[] = [];
    const complete = withKnownMedia(document, { has: (key) => isKind(key, kinds.get(key)!) }, warnings);
    const placed = mapMedia(complete, (item): Media => {
      const file = media.get(item.src)!;
      const src = idOf(item.src);
      if (item.kind === "audio") return { ...item, src };
      if (item.kind === "image") {
        const { animated: _, width: __, height: ___, ...rest } = item;
        return { ...rest, src, ...sizeOf(file), ...(file.animated ? { animated: true } : {}) };
      }
      const { poster, captions, ...rest } = item;
      return {
        ...rest,
        src,
        ...(isKind(poster, "image") ? { poster: idOf(poster), ...sizeOf(media.get(poster)!) } : {}),
        ...(isKind(captions, "captions") ? { captions: idOf(captions) } : {}),
      };
    });
    return {
      title: title?.trim() || null,
      document: placed,
      warnings: warnings.map(({ detail }) => ({
        code: "media.unreadable",
        ...(detail ? { detail: detail.split("\0").at(-1)! } : {}),
      })),
    };
  });
}

const sizeOf = ({ width, height }: StoredFile) => (width && height ? { width, height } : {});

const nothing: ContentDocument = { version: 1, blocks: [], footnotes: [] };

function insertChapter(
  tx: Transaction,
  workId: string,
  chapter: NewChapter,
  sort: number,
  now: Date,
  isInitial: boolean,
) {
  const id = createId();
  const document = reconcileIds(nothing, chapter.document, createId);
  tx.insert(chapters)
    .values({
      id,
      workId,
      number: String(sort),
      sort,
      title: chapter.title,
      narrator: narratorOf(document),
      sourceMedia: {},
      warnings: chapter.warnings,
      revision: 1,
      words: countWords(document),
      initial: isInitial,
      createdAt: now,
    })
    .run();
  tx.insert(chapterRevisions)
    .values({ chapterId: id, revision: 1, title: chapter.title, document, createdAt: now })
    .run();
  return id;
}

function appendChapters(
  tx: Transaction,
  workId: string,
  texts: NewChapter[],
  first: number | null,
  now: Date,
) {
  const isFirst = !hasPublished(tx, workId);
  if (isFirst) tx.update(works).set({ createdAt: now }).where(eq(works.id, workId)).run();
  const last = chaptersInOrder(tx, workId).at(-1)?.sort;
  const start = first ?? Math.floor(last ?? 0) + 1;
  return texts.map((chapter, index) => insertChapter(tx, workId, chapter, start + index, now, isFirst));
}

/** The chapters that are still there get a new text. The ones that are not go to the trash. */
function replaceChapters(tx: Transaction, workId: string, texts: NewChapter[], first: number, now: Date) {
  const isFirst = !hasPublished(tx, workId);
  const current = tx
    .select({ chapter: chapters, document: chapterRevisions.document })
    .from(chapters)
    .leftJoin(
      chapterRevisions,
      and(eq(chapterRevisions.chapterId, chapters.id), eq(chapterRevisions.revision, chapters.revision)),
    )
    .where(and(eq(chapters.workId, workId), isNull(chapters.removedAt)))
    .orderBy(asc(chapters.sort))
    .all()
    .map(({ chapter, document }) => ({ chapter, title: chapter.title, document: document ?? nothing }));
  const pairs = pairChapters(current, texts);
  const kept = new Set(pairs);
  current.forEach(({ chapter }, index) => {
    if (kept.has(index)) return;
    tx.update(chapters).set({ removedAt: now }).where(eq(chapters.id, chapter.id)).run();
  });
  // The ones after everything that there was are news for its readers.
  const lastKnown = pairs.findLastIndex((pair) => pair !== -1);
  const ids = texts.map((text, index) => {
    const previous = current[pairs[index]!];
    if (!previous) {
      const isInitial = isFirst || index < lastKnown || lastKnown === -1;
      return insertChapter(tx, workId, text, first + index, now, isInitial);
    }
    const { chapter } = previous;
    const document = reconcileIds(previous.document, text.document, createId);
    const isSame =
      chapter.revision > 0 &&
      chapter.title === text.title &&
      JSON.stringify(document) === JSON.stringify(previous.document);
    setDraftAside(tx, chapter);
    if (!isSame) {
      const { title, warnings } = text;
      addRevision(tx, chapter, { title, document, now, isFirstOfWork: isFirst, warnings });
    }
    return chapter.id;
  });
  renumber(tx, ids, first);
}
