import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, open, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { pipeline } from "node:stream/promises";
import {
  type ErrorCode,
  type ImportDetail,
  type ImportPlan,
  type ImportSummary,
  MAX_FILE_NAME,
  MAX_IMPORT_FILES,
  MAX_PICTURE_BYTES,
  type ReadText,
  type Received,
  type WorkInput,
  workInputSchema,
} from "@app/api-contract";
import { type ContentDocument, mapMedia, numberChapters, usualReading } from "@app/content";
import { chapterOf, type ImportedChapter, ImportRefusal, joinChapters } from "@app/importers";
import { and, asc, desc, eq, inArray, lt } from "drizzle-orm";
import sharp from "sharp";
import { libraryFor, mustEdit, type Viewer } from "../accounts/access.ts";
import { ownWork } from "../creating/works.ts";
import type { Db, Transaction } from "../db/database.ts";
import { type ImportSource, importFiles, imports } from "../db/schema.ts";
import type { Basket } from "../extensions/bring.ts";
import { createId } from "../ids.ts";
import type { AssetStore, StoredFile } from "../library/asset-store.ts";
import { indexWork } from "../library/chapter-index.ts";
import { HEAD_BYTES, sniff } from "../library/sniff.ts";
import { Refusal } from "../refusal.ts";
import { describeText } from "./describe.ts";
import { duplicateFinder } from "./duplicates.ts";
import { ImportReader, type ReaderLimits } from "./reader.ts";
import { mediaKeys, type PreparedWork, type SourceFile, saveWork, storeMedia } from "./save.ts";
import { type StagedFile, type StagedUnit, Staging } from "./staging.ts";
import type { Container } from "./worker.ts";

export type ImportOptions = {
  db: Db;
  store: AssetStore;
  dataDir: string;
  /** Bytes of the largest file that can be sent. */
  maxUpload: number;
  workerFile?: URL | string | undefined;
  limits?: Partial<ReaderLimits> | undefined;
  /** Fetches the files of a work that is in a catalog. */
  bring?: (order: {
    source: ImportSource;
    basket: Basket;
    signal: AbortSignal;
    onProgress: (part: number) => void;
  }) => Promise<void>;
  /** What came from a catalog is in the library, or it could not be. */
  onBrought?: (
    end: { userId: string; source: ImportSource } & ({ workIds: string[] } | { error: ErrorCode }),
  ) => void;
  onError: (error: Error, id: string) => void;
};

const defaults: ReaderLimits = { readMs: 5 * 60_000, memoryMb: 1024 };
/** Without anyone going back to it. */
const FORGOTTEN_MS = 30 * 86_400_000;
const COVER_WIDTH = 480;

type Row = typeof imports.$inferSelect;
type FileRow = typeof importFiles.$inferSelect;
type SavedWork = ImportSummary["works"][number] & { unit?: number };
type OnePlan = Extract<ImportPlan, { type: "one" }>;

/**
 * Files on their way to the library: they are sent, read in another process, reviewed and saved. Every step is
 * written down, so that a server that stops goes on where it was.
 */
export class Imports {
  private readonly options: ImportOptions;
  private readonly root: string;
  private readonly reader: ImportReader;
  /** Apart, so that who reviews an import does not wait for the ones that are being read. */
  private readonly divider: ImportReader;
  private queue: Promise<void> = Promise.resolve();
  /** At the same time: they spend their time waiting for others. */
  private readonly fetching = new Map<string, { stop: AbortController; done: Promise<void> }>();
  private working: { id: string; stop: AbortController; done: Promise<void> } | undefined;
  private isClosing = false;

  constructor(options: ImportOptions) {
    this.options = options;
    this.root = join(options.dataDir, "imports");
    const reader = {
      workerFile: options.workerFile ?? new URL("./worker.ts", import.meta.url),
      limits: { ...defaults, ...options.limits },
    };
    this.reader = new ImportReader(reader);
    this.divider = new ImportReader(reader);
  }

  /** Goes on with what was left halfway. */
  async resume() {
    const { db } = this.options;
    const folders = new Set(await readdir(this.root).catch(() => []));
    for (const row of db.select().from(imports).orderBy(asc(imports.createdAt)).all()) {
      const needsFiles = row.state !== "done" && row.state !== "failed";
      if (needsFiles && !folders.has(row.id)) {
        // It comes from a copy of the library, and files on their way are not in the copies.
        db.delete(imports).where(eq(imports.id, row.id)).run();
      } else if (row.state === "reading" || row.state === "saving") this.enqueue(row.id);
      else if (row.state === "fetching") this.fetch(row);
      if (needsFiles) folders.delete(row.id);
    }
    for (const name of folders) await rm(join(this.root, name), { recursive: true, force: true });
  }

  /** What is being done is left for the next time. */
  async close() {
    this.isClosing = true;
    this.working?.stop.abort();
    for (const { stop } of this.fetching.values()) stop.abort();
    await Promise.all([this.reader.stop(), this.divider.stop()]);
    await Promise.all([...this.fetching.values()].map(({ done }) => done));
    await this.queue;
  }

  async forgetOld(now: Date) {
    const { db } = this.options;
    const old = db
      .select({ id: imports.id })
      .from(imports)
      .where(
        and(
          lt(imports.updatedAt, new Date(now.getTime() - FORGOTTEN_MS)),
          inArray(imports.state, ["receiving", "ready", "done", "failed"]),
        ),
      )
      .all();
    for (const { id } of old) await this.erase(id);
  }

  list(userId: string): ImportSummary[] {
    const { db } = this.options;
    const rows = db
      .select()
      .from(imports)
      .where(eq(imports.userId, userId))
      .orderBy(desc(imports.createdAt), desc(imports.id))
      .all()
      // Nobody has to look at the ones that go by themselves to a work that is already here.
      .filter(({ source }) => !source?.addTo);
    return rows.map((row) => summarize(row, this.filesOf(row.id)));
  }

  async detail(viewer: Viewer, id: string): Promise<ImportDetail> {
    const row = this.find(viewer.id, id);
    const files = this.filesOf(id);
    const summary = summarize(row, files);
    const received = row.state === "receiving" ? groupReceived(files) : [];
    if (row.state !== "ready" && row.state !== "saving") return { ...summary, received, units: [] };
    const units = await this.staging(id).units();
    const duplicatesOf = duplicateFinder(this.options.db, viewer);
    return {
      ...summary,
      received,
      units: units.map((unit) => {
        const { archive: _, embedded: __, folder: ___, cover, ...visible } = unit;
        const { title, authors = [] } = unit.work;
        const sources = unit.error ? [] : sourcesOf(unit, files);
        return {
          ...visible,
          hasCover: cover !== null,
          duplicates: unit.error
            ? []
            : duplicatesOf({ title, authors, files: sources.map(({ sha256 }) => sha256) }),
        };
      }),
    };
  }

  create(userId: string): { id: string } {
    const id = createId();
    const now = new Date();
    this.options.db
      .insert(imports)
      .values({ id, userId, state: "receiving", works: [], createdAt: now, updatedAt: now })
      .run();
    return { id };
  }

  /** With the files that there are in a catalog. */
  async createFrom(userId: string, source: ImportSource): Promise<{ id: string }> {
    const id = createId();
    const now = new Date();
    await mkdir(join(this.staging(id).folder, "files"), { recursive: true });
    const row = this.options.db
      .insert(imports)
      .values({ id, userId, state: "fetching", source, works: [], createdAt: now, updatedAt: now })
      .returning()
      .get();
    this.fetch(row);
    return { id };
  }

  /** Chapters on their way to this work. */
  isAddingTo(workId: string): boolean {
    const rows = this.options.db.select({ source: imports.source }).from(imports).all();
    return rows.some(({ source }) => source?.addTo === workId);
  }

  /** One of its files, or the picture that will be the cover. */
  async receive(userId: string, id: string, name: string, file: Readable, isCover: boolean) {
    const { db, maxUpload } = this.options;
    const { state } = this.find(userId, id);
    if (state !== (isCover ? "ready" : "receiving")) throw new Refusal("import.notReady");
    const path = safeName(name);
    const staging = this.staging(id);
    await mkdir(join(staging.folder, "files"), { recursive: true });
    const temporary = join(staging.folder, "files", `${createId()}.partial`);
    try {
      const hash = createHash("sha256");
      const limit = isCover ? Math.min(MAX_PICTURE_BYTES, maxUpload) : maxUpload;
      let size = 0;
      await pipeline(
        file,
        async function* (source: AsyncIterable<Buffer>) {
          for await (const chunk of source) {
            size += chunk.length;
            if (size > limit) throw new Refusal("file.tooLarge");
            hash.update(chunk);
            yield chunk;
          }
        },
        createWriteStream(temporary),
      );
      if (isCover && (await typeOf(temporary))?.kind !== "image") throw new Refusal("file.unsupported");
      const files = this.filesOf(id);
      if (files.length >= MAX_IMPORT_FILES) throw new Refusal("import.tooLarge");
      // The one with the same name is sent again: it takes its place.
      const same = files.find((known) => known.isCover === isCover && (isCover || known.name === path));
      const position = same?.position ?? (files.at(-1)?.position ?? -1) + 1;
      const values = { name: path, size, sha256: hash.digest("hex"), isCover };
      // Before waiting for the disk, so that another file does not take the same place.
      db.insert(importFiles)
        .values({ importId: id, position, ...values })
        .onConflictDoUpdate({ target: [importFiles.importId, importFiles.position], set: values })
        .run();
      this.update(id, {});
      await rename(temporary, staging.file(position));
    } finally {
      await rm(temporary, { force: true });
    }
  }

  /** A file that was sent, or a folder with everything in it. */
  async takeOut(userId: string, id: string, name: string) {
    const { db } = this.options;
    if (this.find(userId, id).state !== "receiving") throw new Refusal("import.notReady");
    const path = safeName(name);
    const own = this.filesOf(id).filter((file) => file.name === path || file.name.startsWith(`${path}/`));
    if (own.length === 0) throw new Refusal("notFound");
    db.transaction((tx) => {
      for (const { position } of own) {
        tx.delete(importFiles)
          .where(and(eq(importFiles.importId, id), eq(importFiles.position, position)))
          .run();
      }
      this.update(id, {}, tx);
    });
    for (const { position } of own) await rm(this.staging(id).file(position), { force: true });
  }

  startReading(userId: string, id: string) {
    const { state } = this.find(userId, id);
    if (state !== "receiving") throw new Refusal("import.notReady");
    if (this.filesOf(id).length === 0) throw new Refusal("import.nothing");
    this.update(id, { state: "reading", progress: 0 });
    this.enqueue(id);
  }

  async text(userId: string, id: string, unit: number, chapter: number): Promise<ReadText> {
    const { staging, units } = await this.review(userId, id);
    const found = units[unit];
    if (!found?.chapters[chapter]) throw new Refusal("notFound");
    return describeText(await staging.chapter(found, chapter));
  }

  async divide(userId: string, id: string, index: number, pattern: string | null) {
    const { staging, units } = await this.review(userId, id);
    const unit = units[index];
    if (!unit || unit.error) throw new Refusal("notFound");
    const folder = staging.unit(unit);
    const original = (await staging.original(unit)) ?? unit.chapters;
    if (unit.pattern === null) await staging.keepOriginal(unit);
    const divided = pattern
      ? await this.divider
          .run({ type: "split", folder, chapters: original.length, pattern })
          .catch((error) => Promise.reject(error instanceof ImportRefusal ? new Refusal(error.code) : error))
      : { chapters: original, matches: 0 };
    // Read again: something else may have changed meanwhile.
    const latest = await staging.units();
    latest[index] = { ...latest[index]!, ...divided, pattern };
    await staging.saveUnits(latest);
    this.update(id, { chapters: countChapters(latest) });
  }

  /** The cover of a unit, small and as a picture that can be trusted. */
  async cover(userId: string, id: string, index: number): Promise<Buffer> {
    const { staging, units } = await this.review(userId, id);
    const unit = units[index];
    if (!unit?.cover) throw new Refusal("notFound");
    const source = await staging.source(unit, this.filesOf(id));
    try {
      const file = await source.open(unit.cover);
      if (!file) throw new Refusal("notFound");
      const data = await buffer(limited(file, MAX_PICTURE_BYTES));
      if (sniff(data.subarray(0, HEAD_BYTES))?.kind !== "image") throw new Refusal("notFound");
      return await sharp(data)
        .rotate()
        .resize({ width: COVER_WIDTH, withoutEnlargement: true })
        .webp({ quality: 85 })
        .toBuffer();
    } catch {
      throw new Refusal("notFound");
    } finally {
      source.close();
    }
  }

  async finish(viewer: Viewer, id: string, sent: ImportPlan) {
    const { db } = this.options;
    const { units } = await this.review(viewer.id, id);
    const changes = (workId: string) => {
      mustEdit(db, viewer, workId);
      ownWork(db, workId);
    };
    // From here on it is done without anybody, so the library is already decided.
    const plan = { ...sent, libraryId: libraryFor(db, viewer, sent.libraryId) };
    const isKnown = (index: number) => units[index] !== undefined && units[index].error === null;
    if (plan.type === "each") {
      if (!plan.units.every(({ unit }) => isKnown(unit))) throw new Refusal("request.invalid");
      for (const { replace } of plan.units) if (replace) changes(replace);
    } else {
      const parts = plan.chapters.flatMap((chapter) => chapter.parts);
      const exist = parts.every(({ unit, chapter }) => isKnown(unit) && units[unit]!.chapters[chapter]);
      if (!exist || (plan.target.type === "new" && !plan.work)) throw new Refusal("request.invalid");
      if (plan.target.type !== "new") changes(plan.target.workId);
    }
    // Between reading what there was and here, someone may have sent it already.
    if (this.find(viewer.id, id).state !== "ready") throw new Refusal("import.notReady");
    this.update(id, { state: "saving", progress: 0, error: null, plan });
    this.enqueue(id);
  }

  async remove(userId: string, id: string) {
    this.find(userId, id);
    await this.erase(id);
  }

  private async erase(id: string) {
    this.options.db.delete(imports).where(eq(imports.id, id)).run();
    const fetching = this.fetching.get(id);
    fetching?.stop.abort();
    await fetching?.done;
    if (this.working?.id === id) {
      const { stop, done } = this.working;
      stop.abort();
      await this.reader.stop();
      await done;
    }
    await this.staging(id).remove();
  }

  private staging = (id: string) => new Staging(join(this.root, id));

  private find(userId: string, id: string): Row {
    const row = this.options.db
      .select()
      .from(imports)
      .where(and(eq(imports.id, id), eq(imports.userId, userId)))
      .get();
    if (!row) throw new Refusal("notFound");
    return row;
  }

  private async review(userId: string, id: string) {
    if (this.find(userId, id).state !== "ready") throw new Refusal("import.notReady");
    const staging = this.staging(id);
    return { staging, units: await staging.units() };
  }

  private filesOf(id: string): FileRow[] {
    return this.options.db
      .select()
      .from(importFiles)
      .where(eq(importFiles.importId, id))
      .orderBy(asc(importFiles.position))
      .all();
  }

  private update(id: string, values: Partial<Row>, db: Db | Transaction = this.options.db) {
    db.update(imports)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(imports.id, id))
      .run();
  }

  /** One after another: reading a book takes all that a small computer has. */
  private enqueue(id: string) {
    this.queue = this.queue.then(async () => {
      const row = this.options.db.select().from(imports).where(eq(imports.id, id)).get();
      if (!row || this.isClosing) return;
      const stop = new AbortController();
      const done = (
        row.state === "reading" ? this.read(row, stop.signal) : this.save(row, stop.signal)
      ).catch((error: Error) => {
        if (stop.signal.aborted) return;
        if (!(error instanceof Refusal)) this.options.onError(error, id);
        const code = error instanceof Refusal ? error.code : "server.unexpected";
        // What was read is still there to try again.
        this.update(id, { state: row.state === "saving" ? "ready" : "failed", error: code });
      });
      this.working = { id, stop, done };
      await done;
      this.working = undefined;
      if (!stop.signal.aborted) await this.tellEnd(id);
    });
  }

  private fetch({ id, source }: Row) {
    const { db, bring, onError } = this.options;
    if (!source || !bring) return;
    const stop = new AbortController();
    const { signal } = stop;
    const staging = this.staging(id);
    let files = 0;
    const add = async (get: (path: string) => Promise<string>): Promise<string> => {
      const temporary = join(staging.folder, "files", `${createId()}.partial`);
      try {
        const name = safeName(await get(temporary));
        const hash = createHash("sha256");
        let size = 0;
        for await (const part of createReadStream(temporary)) {
          size += (part as Buffer).length;
          hash.update(part as Buffer);
        }
        signal.throwIfAborted();
        const position = files++;
        if (position >= MAX_IMPORT_FILES) throw new Refusal("import.tooLarge");
        db.insert(importFiles)
          .values({ importId: id, position, name, size, sha256: hash.digest("hex"), isCover: false })
          .run();
        await rename(temporary, staging.file(position));
        return name;
      } finally {
        await rm(temporary, { force: true });
      }
    };
    const work = async () => {
      // What was left halfway starts again.
      db.delete(importFiles).where(eq(importFiles.importId, id)).run();
      await rm(join(staging.folder, "files"), { recursive: true, force: true });
      await mkdir(join(staging.folder, "files"), { recursive: true });
      await bring({
        source,
        signal,
        basket: {
          add,
          write: async (name, text) => {
            await add(async (path) => {
              await writeFile(path, text);
              return name;
            });
          },
        },
        onProgress: (progress) => this.update(id, { progress }),
      });
      signal.throwIfAborted();
      this.update(id, { state: "reading", progress: 0 });
      this.enqueue(id);
    };
    const done = work()
      .catch(async (error: Error) => {
        if (signal.aborted) return;
        if (!(error instanceof Refusal)) onError(error, id);
        this.update(id, {
          state: "failed",
          error: error instanceof Refusal ? error.code : "server.unexpected",
        });
        await staging.remove();
        // It is over: whoever deletes it now does not have to wait for it.
        this.fetching.delete(id);
        await this.tellEnd(id);
      })
      .finally(() => this.fetching.delete(id));
    this.fetching.set(id, { stop, done });
  }

  /** The ones that nobody is looking at end here, whatever happened. */
  private async tellEnd(id: string) {
    const row = this.options.db.select().from(imports).where(eq(imports.id, id)).get();
    const { source, state, error, userId } = row ?? {};
    if (!source?.addTo || !userId || (state !== "done" && !error)) return;
    if (error) this.options.onBrought?.({ userId, source, error });
    await this.erase(id);
  }

  /** Chapters of a work that is followed: whoever follows it already said yes. */
  private addBySelf(id: string, workId: string, units: readonly StagedUnit[]) {
    ownWork(this.options.db, workId);
    const plan: OnePlan = {
      type: "one",
      target: { type: "add", workId },
      work: null,
      cover: null,
      firstNumber: 1,
      chapters: units.flatMap((unit, index) =>
        unit.chapters.map(({ title }, chapter) => ({ title, parts: [{ unit: index, chapter }] })),
      ),
    };
    this.update(id, { state: "saving", plan });
    this.enqueue(id);
  }

  private async read({ id, source }: Row, signal: AbortSignal) {
    const files = this.filesOf(id).filter(({ isCover }) => !isCover);
    const staging = this.staging(id);
    await rm(join(staging.folder, "units"), { recursive: true, force: true });
    const containers = new Map<number, Container>();
    for (const { position, name } of files) {
      containers.set(position, await containerOf(name, staging.file(position)));
    }
    const loose = files.filter(({ position }) => containers.get(position) === "loose");
    // The ones that go together, in the place of the first of them.
    const groups = files.flatMap((file) =>
      containers.get(file.position) !== "loose" ? [[file]] : file === loose[0] ? [loose] : [],
    );
    const units: StagedUnit[] = [];
    for (const [index, group] of groups.entries()) {
      signal.throwIfAborted();
      const container = containers.get(group[0]!.position)!;
      const sent = group.map(({ position, name, size }) => ({
        position,
        name,
        size,
        path: staging.file(position),
      }));
      try {
        const folder = join(staging.folder, "units");
        const task = { type: "read", folder, first: units.length, files: sent, container } as const;
        const onProgress = (part: number) => this.update(id, { progress: (index + part) / groups.length });
        units.push(...(await this.reader.run(task, onProgress)));
      } catch (error) {
        signal.throwIfAborted();
        if (!(error instanceof ImportRefusal)) this.options.onError(error as Error, id);
        const code: ErrorCode = error instanceof ImportRefusal ? error.code : "import.damaged";
        units.push({ ...nothingRead, name: nameOf(group), error: code, folder: units.length });
      }
      this.update(id, { progress: (index + 1) / groups.length });
    }
    signal.throwIfAborted();
    await mkdir(staging.folder, { recursive: true });
    await staging.saveUnits(units.sort((one, other) => byName(one.name, other.name)));
    if (units.some(({ error }) => error === null)) {
      this.update(id, { state: "ready", progress: 0, chapters: countChapters(units) });
      if (source?.addTo) this.addBySelf(id, source.addTo, units);
      return;
    }
    this.update(id, { state: "failed", error: units[0]!.error });
    await staging.remove();
  }

  private async save(row: Row, signal: AbortSignal) {
    const { id, plan } = row;
    const { db } = this.options;
    if (!plan) throw new Refusal("import.notReady");
    const staging = this.staging(id);
    const saved: SavedWork[] = [...row.works];
    const units = await staging.units();
    const files = this.filesOf(id);
    const jobs =
      plan.type === "one"
        ? [{ unit: 0, plan }]
        : plan.units.map(({ unit, replace }) => ({
            unit,
            plan: { ...planForUnit(units[unit]!, unit, replace), libraryId: plan.libraryId },
          }));

    for (const [index, job] of jobs.entries()) {
      if (saved.some((work) => (work.unit ?? 0) === job.unit)) continue;
      const progress = (part: number) => this.update(id, { progress: (index + part) / jobs.length });
      const prepared = await this.prepare(job.plan, staging, units, files, signal, (part) =>
        progress(part * 0.8),
      );
      // The pages that were made here from what a catalog told are not files of anybody.
      if (row.source?.file === null) prepared.sources = [];
      signal.throwIfAborted();
      saveWork(db, prepared, (tx, work) => {
        saved.push({ ...work, unit: job.unit });
        this.update(id, { works: saved }, tx);
      });
      progress(0.85);
    }
    // Also when it stopped right after saving. What is left without it is done when the server starts.
    for (const { id: workId } of saved) await indexWork(db, workId, signal);
    const { source, userId } = row;
    if (source) this.options.onBrought?.({ userId, source, workIds: saved.map((work) => work.id) });
    this.update(id, { state: "done", progress: 1, plan: null });
    await staging.remove();
  }

  /** Puts together the chapters, and keeps their files with the ones of the library. */
  private async prepare(
    plan: OnePlan,
    staging: Staging,
    units: readonly StagedUnit[],
    files: readonly FileRow[],
    signal: AbortSignal,
    onProgress: (part: number) => void,
  ): Promise<PreparedWork> {
    const { store, maxUpload } = this.options;
    const { cover } = plan;
    const used = new Set(plan.chapters.flatMap(({ parts }) => parts.map(({ unit }) => unit)));
    const texts: ImportedChapter[] = [];
    for (const chapter of plan.chapters) {
      signal.throwIfAborted();
      const parts: ImportedChapter[] = [];
      for (const { unit, chapter: index, from = 0, to } of chapter.parts) {
        const { title, document } = await staging.chapter(units[unit]!, index);
        const keyed = withKeys(document, unit);
        const isWhole = from === 0 && to === undefined;
        parts.push(
          isWhole
            ? { title, document: keyed }
            : chapterOf(from === 0 ? title : null, keyed.blocks.slice(from, to), keyed.footnotes),
        );
      }
      const { document } = parts.length === 1 ? parts[0]! : joinChapters(parts);
      texts.push({ title: chapter.title, document });
    }

    const media = new Map<string, StoredFile>();
    const keys = Map.groupBy(new Set(texts.flatMap(({ document }) => [...mediaKeys(document)])), unitOf);
    const total = [...keys.values()].reduce((sum, own) => sum + own.length, 0);
    let count = 0;
    let coverFile: StoredFile | undefined;
    const wanted = new Set([...keys.keys(), ...(cover && cover !== "sent" ? [cover.unit] : [])]);
    for (const unit of wanted) {
      const source = await staging.source(units[unit]!, files);
      try {
        const open = (key: string) => {
          signal.throwIfAborted();
          return source.open(pathOf(key));
        };
        const stored = await storeMedia(store, keys.get(unit) ?? [], open, maxUpload, () => {
          signal.throwIfAborted();
          onProgress(++count / total);
        });
        for (const [key, file] of stored) media.set(key, file);
        const path = units[unit]!.cover;
        if (cover && cover !== "sent" && cover.unit === unit && path) {
          const [picture] = (await storeMedia(store, [path], source.open, maxUpload, () => {})).values();
          if (picture?.kind === "image") coverFile = picture;
        }
      } finally {
        source.close();
      }
    }
    const sent = files.find(({ isCover }) => isCover);
    if (cover === "sent" && sent) {
      coverFile = await store.put(createReadStream(staging.file(sent.position)), maxUpload);
    }

    const sources = new Map<string, SourceFile>();
    for (const unit of used) {
      for (const file of sourcesOf(units[unit]!, files)) {
        await store.copy(staging.file(file.position));
        const { name, sha256, size } = file;
        sources.set(sha256, { name, sha256, size, format: units[unit]!.format! });
      }
    }
    return {
      libraryId: plan.libraryId,
      target: plan.target,
      work: plan.work,
      cover: coverFile ?? null,
      first: plan.firstNumber,
      chapters: texts,
      media,
      sources: [...sources.values()],
    };
  }
}

const KEY = "\0";
const unitOf = (key: string) => Number(key.slice(0, key.indexOf(KEY)));
const pathOf = (key: string) => key.slice(key.indexOf(KEY) + 1);

/** Two files can have a picture with the same name. */
function withKeys(document: ContentDocument, unit: number): ContentDocument {
  const key = (path: string) => `${unit}${KEY}${path}`;
  return mapMedia(document, (media) => ({
    ...media,
    src: key(media.src),
    ...(media.kind === "video" && media.poster ? { poster: key(media.poster) } : {}),
    ...(media.kind === "video" && media.captions ? { captions: key(media.captions) } : {}),
  }));
}

/** The files that a unit was read from. The media that go with them are already in the work. */
function sourcesOf(unit: StagedUnit, files: readonly FileRow[]): FileRow[] {
  const own = files.filter(({ isCover }) => !isCover);
  if (unit.archive !== null) return own.filter(({ position }) => position === unit.archive);
  const single = own.find(({ name }) => name === unit.name);
  if (single) return [single];
  const isText = (name: string) => /\.(?:md|markdown|x?html?|txt|text|css|ya?ml|json)$/i.test(name);
  return own.filter(({ name }) => isText(name) && (!unit.name || name.startsWith(`${unit.name}/`)));
}

function planForUnit(unit: StagedUnit, index: number, replace: string | undefined): OnePlan {
  const { first, titles } = numberChapters(unit.chapters.map(({ title }) => title));
  return {
    type: "one",
    // What someone corrected in the data of the work stays.
    target: replace ? { type: "replace", workId: replace } : { type: "new" },
    work: replace ? null : completeWork(unit),
    cover: unit.cover ? { unit: index } : null,
    firstNumber: first === 0 ? 0 : 1,
    chapters: titles.map((title, chapter) => ({ title, parts: [{ unit: index, chapter }] })),
  };
}

function completeWork(unit: StagedUnit): WorkInput {
  const name = unit.name.split("/").at(-1)!;
  const base: WorkInput = {
    title: name.replace(/\.[a-z0-9]{2,8}$/i, "").trim() || name,
    originalTitle: null,
    authors: [],
    language: "es",
    kind: "novel",
    ...usualReading(unit.work.kind ?? "novel"),
    status: "completed",
    synopsis: "",
    genres: [],
    tags: [],
    contentWarnings: [],
    series: null,
    seriesNumber: null,
    year: null,
    ageRating: null,
  };
  const known: Record<string, unknown> = { ...base };
  // What a file says of itself can be too long, or not make sense.
  for (const [field, value] of Object.entries(unit.work)) {
    const schema = workInputSchema.shape[field as keyof WorkInput];
    const parsed = schema?.safeParse(value);
    if (parsed?.success) known[field] = parsed.data;
  }
  return known as WorkInput;
}

const nothingRead = {
  archive: null,
  format: null,
  work: {},
  cover: null,
  chapters: [],
  warnings: [],
  pattern: null,
  matches: 0,
  embedded: {},
};

const names = new Intl.Collator(undefined, { numeric: true });
/** As the folders of a computer show them. */
const byName = (one: string, other: string) => names.compare(one, other);

const countChapters = (units: readonly StagedUnit[]) =>
  units.reduce((sum, { chapters }) => sum + chapters.length, 0);

/** The folder that was sent, or the first file of a group. */
function nameOf(files: readonly Pick<StagedFile, "name">[]): string {
  const [first] = files;
  const [folder] = first?.name.split("/") ?? [];
  const isFolder = first?.name.includes("/") && files.every(({ name }) => name.startsWith(`${folder}/`));
  return (isFolder ? folder : first?.name) ?? "";
}

/** Folders together, in the order they came. */
function groupReceived(files: readonly FileRow[]): Received[] {
  const groups = new Map<string, Received>();
  for (const { name, size, isCover } of files) {
    if (isCover) continue;
    const [top] = name.split("/") as [string];
    const group = groups.get(top) ?? { name: top, files: 0, size: 0 };
    groups.set(top, { name: top, files: group.files + 1, size: group.size + size });
  }
  return [...groups.values()];
}

function summarize(row: Row, all: readonly FileRow[]): ImportSummary {
  const files = all.filter(({ isCover }) => !isCover);
  const { id, state, progress, error, chapters, works: saved } = row;
  const [first = "", ...others] = groupReceived(files)
    .map(({ name }) => name)
    .sort(byName);
  return {
    id,
    name: row.source?.title ?? first,
    others: row.source ? 0 : others.length,
    state,
    progress,
    error,
    files: files.length,
    chapters,
    works: saved,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** It is never the name of a file here, but the chapters look for their pictures with it. */
function safeName(name: string): string {
  const isBad =
    name.length === 0 ||
    name.length > MAX_FILE_NAME ||
    name.startsWith("/") ||
    /[\\:]|\p{Cc}/u.test(name) ||
    name.split("/").some((part) => part === "" || part === "." || part === "..");
  if (isBad) throw new Refusal("request.invalid");
  return name.normalize("NFC");
}

async function headOf(path: string): Promise<Buffer> {
  const file = await open(path);
  try {
    const { buffer: head, bytesRead } = await file.read(Buffer.alloc(HEAD_BYTES), 0, HEAD_BYTES, 0);
    return head.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}
const typeOf = async (path: string) => sniff(await headOf(path));

/** By what it is, whatever it is called. When it is nothing known, its name says what it wanted to be. */
async function containerOf(name: string, path: string): Promise<Container> {
  const head = (await headOf(path)).toString("latin1");
  if (head.startsWith("PK\x03\x04")) return "zip";
  if (head.startsWith("%PDF-") || /\.pdf$/i.test(name)) return "pdf";
  return /\.(?:zip|cbz|epub|docx)$/i.test(name) ? "zip" : "loose";
}

async function* limited(file: Readable, limit: number) {
  let size = 0;
  for await (const chunk of file) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new Refusal("file.tooLarge");
    yield chunk as Buffer;
  }
}
