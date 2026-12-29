import { dirname, isAbsolute, join, resolve } from "node:path";
import type { FolderPreview, Warning, WatchedFolder } from "@app/api-contract";
import {
  type ContentDocument,
  countWords,
  documentMedia,
  type Media,
  mapMedia,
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
import { and, asc, eq, isNull } from "drizzle-orm";
import { relocateAnnotations } from "../annotations.ts";
import type { Db } from "../db/database.ts";
import {
  chapterRevisions,
  chapters,
  FIRST_LIBRARY,
  linkedFolders,
  watchedFolders,
  works,
} from "../db/schema.ts";
import { createId } from "../ids.ts";
import { Refusal } from "../refusal.ts";
import { getSetting, stopIgnoringFolder } from "../settings.ts";
import type { Asset, AssetStore } from "./asset-store.ts";
import { subfolders } from "./browse.ts";
import { indexChapter } from "./chapter-index.ts";
import { type FileInfo, WorkFolder } from "./work-folder.ts";

type ChapterRow = typeof chapters.$inferSelect;
type MediaByPath = Map<string, Asset | null>;

/** Keeps works in step with the folders they are written in. The folders are only read. */
export class LinkedWorks {
  private readonly db: Db;
  private readonly store: AssetStore;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(db: Db, store: AssetStore) {
    this.db = db;
    this.store = store;
  }

  /** What is in a folder, before adding it. */
  async preview(path: string): Promise<FolderPreview> {
    const folder = isAbsolute(path) ? await WorkFolder.open(path) : null;
    if (!folder) throw new Refusal("folder.notFound");
    const files = chapterFilesInOrder(await folder.files());
    if (files.length === 0) return this.previewShelf(path);

    const { work, warnings } = await readMetadata(folder);
    let words = 0;
    for (const { file } of files) {
      const parsed = parseChapter((await folder.readText(file)) ?? "");
      words += countWords(parsed.document);
      warnings.push(...parsed.warnings.map((warning) => ({ ...warning, file })));
      for (const { src } of documentMedia(parsed.document)) {
        if (!(await folder.find(src))) warnings.push({ code: "media.notFound", detail: src, file });
      }
    }
    const { title, authors } = work;
    const linked = this.isInLibrary(path);
    return {
      type: "work",
      path: resolve(path),
      title,
      authors,
      chapters: files.length,
      words,
      warnings,
      linked,
    };
  }

  private async previewShelf(path: string): Promise<FolderPreview> {
    const inside = await Promise.all((await worksInside(path)).map((place) => WorkFolder.open(place)));
    const found = await Promise.all(
      inside.flatMap((folder) =>
        folder
          ? [
              Promise.all([readMetadata(folder), folder.files()]).then(([{ work }, files]) => ({
                path: join(resolve(path), folder.name),
                title: work.title,
                chapters: chapterFilesInOrder(files).length,
                linked: this.isInLibrary(join(path, folder.name)),
              })),
            ]
          : [],
      ),
    );
    if (found.length === 0) throw new Refusal("folder.noChapters");
    return { type: "shelf", path: resolve(path), works: found };
  }

  /** Adds the work of a folder, or all the ones it has inside, and from then on the new ones too. */
  add(path: string, libraryId = FIRST_LIBRARY): Promise<string[]> {
    return this.inTurn(async () => {
      const folder = isAbsolute(path) ? await WorkFolder.open(path) : null;
      if (!folder) throw new Refusal("folder.notFound");
      if (chapterFilesInOrder(await folder.files()).length > 0) return [await this.linkNow(path, libraryId)];

      const inside = await worksInside(path);
      if (inside.length === 0) throw new Refusal("folder.noChapters");
      const shelf = resolve(path);
      const isWatched = this.db.select().from(watchedFolders).where(eq(watchedFolders.path, shelf)).get();
      const pending = inside.filter((place) => !this.isInLibrary(place));
      if (isWatched && pending.length === 0) throw new Refusal("folder.alreadyLinked");
      this.db
        .insert(watchedFolders)
        .values({ id: createId(), path: shelf, libraryId, createdAt: new Date() })
        .onConflictDoUpdate({ target: watchedFolders.path, set: { libraryId } })
        .run();
      const added: string[] = [];
      for (const place of pending) added.push(await this.linkNow(place, libraryId));
      return added;
    });
  }

  async watched(): Promise<WatchedFolder[]> {
    const { path, available } = linkedFolders;
    const linked = this.db
      .select({ id: works.id, path, available, libraryId: works.libraryId, title: works.title })
      .from(linkedFolders)
      .innerJoin(works, eq(works.id, linkedFolders.workId))
      .where(isNull(works.removedAt))
      .orderBy(asc(path))
      .all();
    const rows = this.db.select().from(watchedFolders).orderBy(asc(watchedFolders.path)).all();
    const isInside = (work: { path: string }) => rows.some((shelf) => dirname(work.path) === shelf.path);
    const shelves = rows.map(async (shelf) => ({
      id: shelf.id,
      path: shelf.path,
      libraryId: shelf.libraryId,
      title: null,
      works: linked.filter((work) => dirname(work.path) === shelf.path).length,
      available: (await subfolders(shelf.path)) !== null,
    }));
    const alone = linked.filter((work) => !isInside(work)).map((work) => ({ ...work, works: 1 }));
    return [...(await Promise.all(shelves)), ...alone];
  }

  /** The works that came from it stay. */
  stopWatching(id: string): boolean {
    return this.db.delete(watchedFolders).where(eq(watchedFolders.id, id)).run().changes > 0;
  }

  /** Whether the folder is known, also with its work in the trash or deleted. */
  isKnown(path: string): boolean {
    return this.rowOf(path) !== undefined || getSetting(this.db, "ignoredFolders").includes(resolve(path));
  }

  private isInLibrary(path: string): boolean {
    const row = this.rowOf(path);
    return row !== undefined && row.removedAt === null;
  }

  private rowOf(path: string) {
    return this.db
      .select({ workId: works.id, removedAt: works.removedAt })
      .from(linkedFolders)
      .innerJoin(works, eq(works.id, linkedFolders.workId))
      .where(eq(linkedFolders.path, resolve(path)))
      .get();
  }

  link(path: string): Promise<string> {
    return this.inTurn(() => this.linkNow(path, FIRST_LIBRARY));
  }

  private async linkNow(path: string, libraryId: string): Promise<string> {
    const known = this.rowOf(path);
    if (known?.removedAt === null) throw new Refusal("folder.alreadyLinked");
    const folder = await WorkFolder.open(path);
    if (!folder) throw new Refusal("folder.notFound");
    if (chapterFilesInOrder(await folder.files()).length === 0) throw new Refusal("folder.noChapters");
    if (known) {
      // It was in the trash, with everything that was read and noted in it.
      this.db.update(works).set({ removedAt: null }).where(eq(works.id, known.workId)).run();
      await this.sync(known.workId, folder, false);
      return known.workId;
    }

    const workId = createId();
    const { work } = await readMetadata(folder);
    this.db.transaction((tx) => {
      tx.insert(works)
        .values({ id: workId, libraryId, ...work, createdAt: new Date() })
        .run();
      tx.insert(linkedFolders)
        .values({ workId, path: resolve(path), available: true, warnings: [] })
        .run();
      stopIgnoringFolder(tx, resolve(path));
    });
    await this.sync(workId, folder, true);
    return workId;
  }

  /** Reads every linked folder again. Tells how many works changed, and the folders that could not be read. */
  refresh(): Promise<{ changed: number; missing: string[] }> {
    return this.inTurn(async () => {
      let changed = 0;
      const missing: string[] = [];
      for (const { path, libraryId } of this.db.select().from(watchedFolders).all()) {
        if ((await subfolders(path)) === null) missing.push(path);
        for (const place of await worksInside(path)) {
          if (this.isKnown(place)) continue;
          await this.linkNow(place, libraryId);
          changed += 1;
        }
      }
      const linked = this.db
        .select({ workId: works.id, path: linkedFolders.path, available: linkedFolders.available })
        .from(linkedFolders)
        .innerJoin(works, eq(works.id, linkedFolders.workId))
        .where(isNull(works.removedAt))
        .all();
      for (const { workId, path, available } of linked) {
        const folder = await WorkFolder.open(path);
        const reachable = folder !== null && chapterFilesInOrder(await folder.files()).length > 0;
        // It may have been deleted for good while the others were being read.
        if (!this.rowOf(path)) continue;
        if (!reachable && !missing.includes(dirname(path))) missing.push(path);
        if (reachable !== available) {
          this.db
            .update(linkedFolders)
            .set({ available: reachable })
            .where(eq(linkedFolders.workId, workId))
            .run();
        }
        const isNew = reachable && (await this.sync(workId, folder, false));
        if (isNew || reachable !== available) changed += 1;
      }
      return { changed, missing };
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

/** The folders inside one that are works. One with loose texts, such as notes, is only added by choosing it. */
async function worksInside(path: string): Promise<string[]> {
  const places = ((await subfolders(path)) ?? []).map((name) => join(path, name));
  const found = await Promise.all(
    places.map(async (place) => {
      const files = await WorkFolder.open(place).then((folder) => folder?.files().catch(() => []));
      const isWork = files?.some((name) => name === "work.yaml" || /^\d.*\.md$/i.test(name));
      return isWork && chapterFilesInOrder(files ?? []).length > 0;
    }),
  );
  return places.filter((_, index) => found[index]);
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
  return mapMedia(document, (item) => {
    const asset = media.get(item.src);
    if (item.kind === "video") {
      const video = withCompanions(item, media);
      return asset ? { ...video, src: asset.id } : video;
    }
    if (!asset) return item;
    if (item.kind === "audio" || !asset.width || !asset.height) return { ...item, src: asset.id };
    const { animated: _, ...rest } = item;
    const size = { width: asset.width, height: asset.height };
    return { ...rest, src: asset.id, ...size, ...(asset.animated ? { animated: true } : {}) };
  });
}

function withCompanions(video: Extract<Media, { kind: "video" }>, media: MediaByPath) {
  const companions = videoCompanions(video.src);
  const poster = companions.posters.map((path) => media.get(path)).find((asset) => asset != null);
  const captions = media.get(companions.captions);
  return {
    ...video,
    ...(captions ? { captions: captions.id } : {}),
    ...(poster ? { poster: poster.id } : {}),
    // Without tools to open videos, its still is what tells how much space to keep.
    ...(poster?.width && poster.height ? { width: poster.width, height: poster.height } : {}),
  };
}

const sameValues = (next: object, current: object) =>
  Object.entries(next).every(
    ([key, value]) => JSON.stringify(value) === JSON.stringify((current as Record<string, unknown>)[key]),
  );
