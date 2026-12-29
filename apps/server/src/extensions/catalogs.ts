import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type BringInput,
  type Catalog,
  type CatalogEntries,
  type CatalogWork,
  type ErrorCode,
  type Following,
  MAX_PICTURE_BYTES,
} from "@app/api-contract";
import { type SourceCard, speaking } from "@app/extension-sdk";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import type { Viewer } from "../accounts/access.ts";
import type { Db } from "../db/database.ts";
import { followedWorks, type ImportSource, users, works } from "../db/schema.ts";
import { duplicateFinder } from "../importing/duplicates.ts";
import type { Imports } from "../importing/imports.ts";
import { HEAD_BYTES, sniff } from "../library/sniff.ts";
import { Refusal } from "../refusal.ts";
import { canFollow, codeOf, type Extensions } from "./extensions.ts";

type Options = { db: Db; extensions: Extensions; imports: Imports };
type End = { userId: string; source: ImportSource } & ({ workIds: string[] } | { error: ErrorCode });

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const COVER_WIDTH = 480;

/** What there is in other places, how it comes here, and what is new in what came. */
export class Catalogs {
  private readonly options: Options;

  constructor(options: Options) {
    this.options = options;
  }

  list(languages?: string): Catalog[] {
    return this.options.extensions.ready().map(({ id, description: { manifest, functions } }) => {
      const { name, description } = speaking(manifest, languages);
      const [canBrowse, canSearch] = [functions.includes("browse"), functions.includes("search")];
      return { id, name, description, canBrowse, canSearch };
    });
  }

  async entries(
    viewer: Viewer,
    id: string,
    { path = null, text, next = null }: { path?: string | null; text?: string; next?: string | null },
  ): Promise<CatalogEntries> {
    const { extensions, db } = this.options;
    const page = text
      ? await extensions.call(id, "search", { text, next })
      : await extensions.call(id, "browse", { path, next });
    const known = knownIn(db, viewer);
    return { ...page, works: page.works.map((work) => ({ ...work, workId: known(work) })) };
  }

  async work(viewer: Viewer, id: string, work: string): Promise<CatalogWork> {
    const { extensions, db } = this.options;
    const found = await extensions.call(id, "getWork", { work });
    const chapters = found.files.length > 0 ? [] : await this.chaptersOf(id, work);
    return {
      ...found,
      files: found.files.map(({ name, size }) => ({ name, size })),
      chapters: chapters.map(({ title }) => ({ title })),
      workId: knownIn(db, viewer)(found),
    };
  }

  /** A cover, small and as a picture that can be trusted. */
  async picture(id: string, url: string): Promise<Buffer> {
    const folder = await mkdtemp(join(tmpdir(), "picture-"));
    try {
      const path = join(folder, "picture");
      await this.options.extensions.download(id, { url, path, maxBytes: MAX_PICTURE_BYTES });
      const data = await readFile(path);
      if (sniff(data.subarray(0, HEAD_BYTES))?.kind !== "image") throw new Refusal("notFound");
      return await sharp(data)
        .rotate()
        .resize({ width: COVER_WIDTH, withoutEnlargement: true })
        .webp({ quality: 85 })
        .toBuffer();
    } catch {
      throw new Refusal("notFound");
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  /** Leaves it among the imports, where it is reviewed like any other file. */
  async bring(viewer: Viewer, id: string, { work, file, follow }: BringInput): Promise<{ id: string }> {
    const { extensions, imports } = this.options;
    const { files, title } = await extensions.call(id, "getWork", { work });
    const chosen = file === null ? null : files[file];
    if (chosen === undefined) throw new Refusal("request.invalid");
    const chapters = chosen ? [] : await this.chaptersOf(id, work);
    if (!chosen && chapters.length === 0) throw new Refusal("import.nothing");
    return imports.createFrom(viewer.id, {
      extensionId: id,
      work,
      title,
      file: chosen && { name: chosen.name, url: chosen.url },
      chapters,
      follow: follow && !chosen,
      addTo: null,
    });
  }

  following(workId: string, languages?: string): Following | null {
    const row = this.followed(workId);
    if (!row) return null;
    const extension = this.options.extensions.list(languages).find(({ id }) => id === row.extensionId);
    return {
      source: extension?.name ?? row.extensionId,
      active: extension?.enabled === true && extension.isComplete,
      checkedAt: row.checkedAt.toISOString(),
      error: row.error,
    };
  }

  unfollow(workId: string) {
    this.options.db.delete(followedWorks).where(eq(followedWorks.workId, workId)).run();
  }

  /** Whether there is some work, or some list of extensions, that nobody looks at since long ago. */
  isDue = (now: Date): boolean => this.due(now).length > 0 || this.hasOldRepository(now);

  /** Looks for new chapters: of everything, or only of what it is time for. Tells how many there are. */
  async refresh(now: Date | null): Promise<number> {
    if (now === null || this.hasOldRepository(now)) await this.options.extensions.refreshRepositories();
    let amount = 0;
    for (const { workId } of now ? this.due(now) : this.active()) amount += await this.check(workId);
    return amount;
  }

  /** Brings the chapters that are new in a work. What is already here is never changed. */
  async check(workId: string): Promise<number> {
    const { db, imports } = this.options;
    const row = this.followed(workId);
    if (!row) throw new Refusal("notFound");
    if (imports.isAddingTo(workId)) return 0;
    const work = db.select().from(works).where(eq(works.id, workId)).get();
    const userId = row.userId ?? db.select().from(users).where(eq(users.role, "admin")).get()?.id;
    if (!work || work.removedAt || !userId) return 0;
    try {
      const known = new Set(row.known);
      const chapters = await this.chaptersOf(row.extensionId, row.remoteId);
      const fresh = chapters.filter(({ id }) => !known.has(id));
      this.note(workId, { error: null });
      if (fresh.length === 0) return 0;
      await imports.createFrom(userId, {
        extensionId: row.extensionId,
        work: row.remoteId,
        title: work.title,
        file: null,
        chapters: fresh,
        follow: true,
        addTo: workId,
      });
      return fresh.length;
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      this.note(workId, { error: codeOf(error) });
      return 0;
    }
  }

  /** What was brought is in the library. From here on, only the chapters that are not in it matter. */
  brought = ({ userId, source, ...end }: End) => {
    const { extensionId, work, chapters, addTo } = source;
    const ids = chapters.map(({ id }) => id);
    if (addTo) {
      const row = this.followed(addTo);
      if (!row) return;
      if ("error" in end) this.note(addTo, { error: end.error });
      else this.note(addTo, { known: [...new Set([...row.known, ...ids])], error: null });
      return;
    }
    const [workId, ...others] = "workIds" in end ? end.workIds : [];
    // Divided in several works, nobody knows where the next chapter goes.
    if (!source.follow || !workId || others.length > 0) return;
    const { db, extensions } = this.options;
    if (!extensions.list().some(({ id }) => id === extensionId)) return;
    const values = { extensionId, remoteId: work, userId, known: ids, checkedAt: new Date(), error: null };
    db.insert(followedWorks)
      .values({ workId, ...values })
      .onConflictDoUpdate({ target: followedWorks.workId, set: values })
      .run();
  };

  private async chaptersOf(id: string, work: string) {
    const { extensions } = this.options;
    if (!canFollow(extensions.get(id))) return [];
    const chapters = await extensions.call(id, "listChapters", { work });
    // Repeated, it would come twice.
    return [...new Map(chapters.map((chapter) => [chapter.id, chapter])).values()];
  }

  private followed = (workId: string) =>
    this.options.db.select().from(followedWorks).where(eq(followedWorks.workId, workId)).get();

  private note(workId: string, values: Partial<typeof followedWorks.$inferInsert>) {
    this.options.db
      .update(followedWorks)
      .set({ checkedAt: new Date(), ...values })
      .where(eq(followedWorks.workId, workId))
      .run();
  }

  /** The ones whose extension can be used, with the minutes that it leaves between two looks. */
  private active() {
    const every = new Map(this.options.extensions.ready().map(({ id, checkEvery }) => [id, checkEvery]));
    return this.options.db
      .select()
      .from(followedWorks)
      .all()
      .flatMap((row) => {
        const minutes = every.get(row.extensionId);
        return minutes === undefined ? [] : [{ ...row, minutes }];
      });
  }

  private due = (now: Date) =>
    this.active().filter(
      ({ checkedAt, minutes }) => minutes > 0 && now.getTime() - checkedAt.getTime() >= minutes * MINUTE_MS,
    );

  private hasOldRepository = (now: Date) =>
    this.options.extensions
      .listRepositories()
      .some(({ checkedAt }) => now.getTime() - Date.parse(checkedAt) >= DAY_MS);
}

/** The work of the library that seems to be the same. */
function knownIn(db: Db, viewer: Viewer) {
  const find = duplicateFinder(db, viewer);
  return ({ title, authors }: Pick<SourceCard, "title" | "authors">) =>
    find({ title, authors, files: [] })[0]?.workId ?? null;
}
