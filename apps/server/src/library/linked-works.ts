import { resolve } from "node:path";
import type { Warning } from "@app/api-contract";
import {
  allBlocks,
  type ContentDocument,
  countWords,
  documentMedia,
  type Media,
  reconcileIds,
} from "@app/content";
import {
  type ChapterFile,
  chapterFilesInOrder,
  IMPORT_VERSION,
  mediaKind,
  narratorOf,
  parseChapter,
  parseWork,
  videoCompanions,
  type WorkMetadata,
} from "@app/importers";
import { and, eq } from "drizzle-orm";
import { relocateAnnotations } from "../annotations.ts";
import type { Db } from "../db/database.ts";
import { chapterRevisions, chapters, linkedFolders, works } from "../db/schema.ts";
import { createId } from "../ids.ts";
import type { Asset, AssetStore } from "./asset-store.ts";
import { indexChapter } from "./chapter-index.ts";
import { type FileInfo, WorkFolder } from "./work-folder.ts";

type ChapterRow = typeof chapters.$inferSelect;
type MediaByPath = Map<string, Asset | null>;

export class LinkFolderError extends Error {
  readonly code: "folder.notFound" | "folder.noChapters" | "folder.alreadyLinked";
  constructor(code: LinkFolderError["code"]) {
    super(code);
    this.code = code;
  }
}

/** Keeps works in step with the folders they are written in. The folders are only read. */
export class LinkedWorks {
  private readonly db: Db;
  private readonly store: AssetStore;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(db: Db, store: AssetStore) {
    this.db = db;
    this.store = store;
  }

  isLinked(path: string): boolean {
    return !!this.db
      .select()
      .from(linkedFolders)
      .where(eq(linkedFolders.path, resolve(path)))
      .get();
  }

  link(path: string): Promise<string> {
    return this.inTurn(async () => {
      if (this.isLinked(path)) throw new LinkFolderError("folder.alreadyLinked");
      const folder = await WorkFolder.open(path);
      if (!folder) throw new LinkFolderError("folder.notFound");
      if (chapterFilesInOrder(await folder.files()).length === 0)
        throw new LinkFolderError("folder.noChapters");

      const workId = createId();
      const { work } = await readMetadata(folder);
      this.db.transaction((tx) => {
        tx.insert(works)
          .values({ id: workId, ...work, createdAt: new Date() })
          .run();
        tx.insert(linkedFolders)
          .values({ workId, path: resolve(path), available: true, warnings: [] })
          .run();
      });
      await this.sync(workId, folder, true);
      return workId;
    });
  }

  /** Reads every linked folder again. Tells whether anything changed. */
  refresh(): Promise<boolean> {
    return this.inTurn(async () => {
      let changed = false;
      for (const { workId, path, available } of this.db.select().from(linkedFolders).all()) {
        const folder = await WorkFolder.open(path);
        const reachable = folder !== null && chapterFilesInOrder(await folder.files()).length > 0;
        if (reachable !== available) {
          this.db
            .update(linkedFolders)
            .set({ available: reachable })
            .where(eq(linkedFolders.workId, workId))
            .run();
          changed = true;
        }
        if (reachable && (await this.sync(workId, folder, false))) changed = true;
      }
      return changed;
    });
  }

  /** One at a time: two readings of the same folder would create its chapters twice. */
  private inTurn<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async sync(workId: string, folder: WorkFolder, initial: boolean): Promise<boolean> {
    const files = await folder.files();
    const media: MediaByPath = new Map();
    let changed = await this.syncMetadata(workId, folder, files);

    const rows = this.db.select().from(chapters).where(eq(chapters.workId, workId)).all();
    const pending = pairWithRows(chapterFilesInOrder(files), rows);
    for (const { file, row } of pending) {
      if (await this.syncChapter(workId, folder, file, row, media, initial)) changed = true;
    }

    const kept = new Set(pending.map(({ row }) => row?.id));
    for (const row of rows) {
      if (kept.has(row.id) || row.removedAt) continue;
      this.db.update(chapters).set({ removedAt: new Date() }).where(eq(chapters.id, row.id)).run();
      changed = true;
    }
    return changed;
  }

  private async syncMetadata(workId: string, folder: WorkFolder, files: string[]): Promise<boolean> {
    const { work, warnings } = await readMetadata(folder);
    const coverFile = files.find((name) => /^cover\.[a-z0-9]+$/i.test(name) && mediaKind(name) === "image");
    const info = coverFile ? await folder.find(coverFile) : null;
    const cover = info ? await this.store.fromFile(workId, info) : null;

    const current = this.db
      .select()
      .from(works)
      .innerJoin(linkedFolders, eq(linkedFolders.workId, works.id))
      .where(eq(works.id, workId))
      .get()!;
    // A data file caught while it is being saved must not erase the title.
    const unreadable = warnings.some((warning) => warning.code === "work.unreadable");
    const next = { ...(unreadable ? {} : work), coverAssetId: cover?.id ?? null };
    let changed = false;
    if (!sameValues(next, current.works)) {
      this.db.update(works).set(next).where(eq(works.id, workId)).run();
      changed = true;
    }
    if (JSON.stringify(current.linked_folders.warnings) !== JSON.stringify(warnings)) {
      this.db.update(linkedFolders).set({ warnings }).where(eq(linkedFolders.workId, workId)).run();
      changed = true;
    }
    return changed;
  }

  private async syncChapter(
    workId: string,
    folder: WorkFolder,
    { file, number }: ChapterFile,
    row: ChapterRow | undefined,
    media: MediaByPath,
    initial: boolean,
  ): Promise<boolean> {
    const info = await folder.find(file);
    if (!info) return false;
    if (row && (await this.isUpToDate(folder, info, row, media))) {
      if (row.number === number && !row.removedAt) return false;
      this.db
        .update(chapters)
        .set({ number, sort: Number(number), removedAt: null })
        .where(eq(chapters.id, row.id))
        .run();
      return true;
    }

    const parsed = parseChapter((await folder.readText(file)) ?? "");
    const warnings: Warning[] = parsed.warnings.map((warning) => ({ ...warning, file }));
    const now = new Date();

    // An empty file over a chapter with text is a file caught while it is being saved.
    if (row && row.words > 0 && parsed.document.blocks.length === 0) {
      this.db.update(chapters).set({ warnings, removedAt: null }).where(eq(chapters.id, row.id)).run();
      return true;
    }

    const sourceMedia: Record<string, string | null> = {};
    const find = async (path: string) => {
      const asset = await this.findMedia(workId, folder, path, media);
      // Also when it is missing: if it arrives later, the chapter is read again.
      sourceMedia[path] = asset?.id ?? null;
      return asset;
    };
    for (const { kind, src } of documentMedia(parsed.document)) {
      if (!(await find(src))) warnings.push({ code: "media.notFound", detail: src, file });
      if (kind !== "video") continue;
      const { posters, captions } = videoCompanions(src);
      for (const path of [...posters, captions]) await find(path);
    }
    const imported = withAssets(parsed.document, media);
    const previous = row
      ? this.db
          .select()
          .from(chapterRevisions)
          .where(and(eq(chapterRevisions.chapterId, row.id), eq(chapterRevisions.revision, row.revision)))
          .get()?.document
      : undefined;
    const document = reconcileIds(previous ?? { ...imported, blocks: [], footnotes: [] }, imported, createId);
    const isNewText = !previous || JSON.stringify(previous) !== JSON.stringify(document);
    const revision = (row?.revision ?? 0) + (isNewText ? 1 : 0);
    const values = {
      number,
      sort: Number(number),
      title: parsed.title,
      narrator: narratorOf(document),
      importVersion: IMPORT_VERSION,
      sourceFile: file,
      sourceSize: info.size,
      sourceModifiedMs: info.modifiedMs,
      sourceMedia,
      warnings,
      revision,
      words: countWords(document),
      removedAt: null,
    };
    const changed =
      isNewText ||
      !row ||
      row.title !== parsed.title ||
      row.narrator !== values.narrator ||
      row.number !== number ||
      row.removedAt !== null ||
      JSON.stringify(row.warnings) !== JSON.stringify(warnings);

    this.db.transaction((tx) => {
      const id = row?.id ?? createId();
      if (row) tx.update(chapters).set(values).where(eq(chapters.id, id)).run();
      else
        tx.insert(chapters)
          .values({ id, workId, initial, createdAt: now, ...values })
          .run();
      if (!isNewText) {
        if (row?.title !== parsed.title) indexChapter(tx, { id, title: parsed.title, revision, document });
        return;
      }
      tx.insert(chapterRevisions).values({ chapterId: id, revision, document, createdAt: now }).run();
      relocateAnnotations(tx, id, revision, document);
      indexChapter(tx, { id, title: parsed.title, revision, document });
    });
    return changed;
  }

  private async isUpToDate(folder: WorkFolder, info: FileInfo, row: ChapterRow, media: MediaByPath) {
    if (
      row.importVersion !== IMPORT_VERSION ||
      row.sourceFile !== info.path ||
      row.sourceSize !== info.size ||
      row.sourceModifiedMs !== info.modifiedMs
    ) {
      return false;
    }
    for (const [path, assetId] of Object.entries(row.sourceMedia)) {
      if (((await this.findMedia(row.workId, folder, path, media))?.id ?? null) !== assetId) return false;
    }
    return true;
  }

  private async findMedia(workId: string, folder: WorkFolder, path: string, media: MediaByPath) {
    const known = media.get(path);
    if (known !== undefined) return known;
    const info = await folder.find(path);
    const asset = info ? await this.store.fromFile(workId, info) : null;
    media.set(path, asset);
    return asset;
  }
}

async function readMetadata(
  folder: WorkFolder,
): Promise<{ work: WorkMetadata & { title: string }; warnings: Warning[] }> {
  const { work, warnings } = parseWork((await folder.readText("work.yaml")) ?? "");
  return { work: { ...work, title: work.title ?? folder.name }, warnings };
}

/** A chapter is known by its file. A file with a new name takes over the chapter that had its number. */
function pairWithRows(files: ChapterFile[], rows: ChapterRow[]) {
  const byFile = new Map(rows.map((row) => [row.sourceFile, row]));
  const names = new Set(files.map(({ file }) => file));
  const orphans = rows.filter((row) => !names.has(row.sourceFile ?? ""));
  return files.map((file) => {
    let row = byFile.get(file.file);
    if (!row) {
      const index = orphans.findIndex((orphan) => orphan.number === file.number);
      if (index !== -1) [row] = orphans.splice(index, 1);
    }
    return { file, row };
  });
}

function withAssets(document: ContentDocument, media: MediaByPath): ContentDocument {
  const copy = structuredClone(document);
  const replace = (item: Media) => {
    if (item.kind === "video") addCompanions(item, media);
    const asset = media.get(item.src);
    if (!asset) return;
    item.src = asset.id;
    if (item.kind === "image" && asset.width && asset.height) {
      item.width = asset.width;
      item.height = asset.height;
      if (asset.animated) item.animated = true;
      else delete item.animated;
    }
  };
  const blocks = [...allBlocks(copy), ...copy.footnotes.flatMap((note) => note.blocks)];
  for (const block of blocks) {
    if (block.type === "media") replace(block.media);
    else if (block.type === "gallery") block.items.forEach(replace);
  }
  return copy;
}

function addCompanions(video: Extract<Media, { kind: "video" }>, media: MediaByPath) {
  const companions = videoCompanions(video.src);
  const poster = companions.posters.map((path) => media.get(path)).find((asset) => asset != null);
  const captions = media.get(companions.captions);
  if (captions) video.captions = captions.id;
  if (!poster) return;
  video.poster = poster.id;
  // Without tools to open videos, its still is what tells how much space to keep.
  if (poster.width && poster.height) {
    video.width = poster.width;
    video.height = poster.height;
  }
}

const sameValues = (next: object, current: object) =>
  Object.entries(next).every(
    ([key, value]) => JSON.stringify(value) === JSON.stringify((current as Record<string, unknown>)[key]),
  );
