import { readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { eq, inArray, lt, sql } from "drizzle-orm";
import { makeBackup } from "./backup.ts";
import { purgeTrash } from "./creating/trash.ts";
import type { Db, Sqlite } from "./db/database.ts";
import { assets, workSources, works } from "./db/schema.ts";
import type { Imports } from "./importing/imports.ts";
import type { AssetStore } from "./library/asset-store.ts";

const HOUR_MS = 3_600_000;
/** Time to undo a deletion, or to use a file that was just sent. */
const UNUSED_FOR_MS = 7 * 24 * HOUR_MS;

type Options = {
  db: Db;
  sqlite: Sqlite;
  store: AssetStore;
  imports: Imports;
  backups: string;
  onError: (error: Error, task: string) => void;
};

/** What the server does once a day by itself: a copy of everything, and throwing away what nobody needs. */
export class Maintenance {
  private readonly options: Options;
  private readonly timer: NodeJS.Timeout;
  private lastDay = "";
  private running: Promise<void> = Promise.resolve();

  constructor(options: Options) {
    this.options = options;
    // Every hour, because a computer that sleeps loses count of a whole day.
    this.timer = setInterval(() => this.check(), HOUR_MS);
    this.timer.unref();
    this.check();
  }

  /** Waits for what is being done. */
  async stop() {
    clearInterval(this.timer);
    await this.running;
  }

  private check() {
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    if (day === this.lastDay) return;
    this.lastDay = day;
    this.running = this.running.then(() => this.run(now));
  }

  private async run(now: Date) {
    const { db, sqlite, store, imports, backups, onError } = this.options;
    const attempt = async (task: string, action: () => unknown) => {
      try {
        await action();
      } catch (error) {
        onError(error as Error, task);
      }
    };
    // The copy goes first: what is thrown away today is still in it.
    await attempt("backup", () => makeBackup({ sqlite, media: store.root, folder: backups, now }));
    await attempt("trash", () => purgeTrash(db, now));
    await attempt("imports", () => imports.forgetOld(now));
    await attempt("media", () => collectGarbage(db, store, now));
  }
}

/** Deletes the media of works written here that no text uses, and the files that belong to no work. */
export async function collectGarbage(db: Db, store: AssetStore, now: Date) {
  const old = db
    .select({ id: assets.id, workId: assets.workId })
    .from(assets)
    .where(lt(assets.createdAt, new Date(now.getTime() - UNUSED_FOR_MS)))
    .all();
  for (const [workId, candidates] of Map.groupBy(old, (asset) => asset.workId)) {
    // In a linked work, they are the ones of its folder.
    if (db.get(sql`select 1 from linked_folders where work_id = ${workId}`)) continue;
    const unused = new Set(candidates.map(({ id }) => id));
    for (const id of usedIn(db, workId)) unused.delete(id);
    if (unused.size > 0) {
      db.delete(assets)
        .where(inArray(assets.id, [...unused]))
        .run();
    }
  }

  const known = new Set(
    db
      .selectDistinct({ sha256: assets.sha256 })
      .from(assets)
      .all()
      .concat(db.selectDistinct({ sha256: workSources.sha256 }).from(workSources).all())
      .map(({ sha256 }) => sha256),
  );
  const entries = await readdir(store.root, { recursive: true, withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const [sha256 = ""] = entry.name.split(".");
    if (!entry.isFile() || known.has(sha256)) continue;
    const path = join(entry.parentPath, entry.name);
    const info = await stat(path).catch(() => null);
    // A recent one may still be arriving.
    if (info && now.getTime() - info.mtimeMs > HOUR_MS) await rm(path, { force: true });
  }
}

/** Every file named in the texts of a work: published, being written, or in the history. */
function* usedIn(db: Db, workId: string): Generator<string> {
  const cover = db.select({ id: works.coverAssetId }).from(works).where(eq(works.id, workId)).get()?.id;
  if (cover) yield cover;
  for (const table of ["chapter_revisions", "drafts", "chapter_snapshots"]) {
    const texts = db.all<{ document: string }>(sql`
      select t.document from ${sql.identifier(table)} t join chapters c on c.id = t.chapter_id
      where c.work_id = ${workId}`);
    for (const { document } of texts) {
      for (const [, id] of document.matchAll(/"(?:src|poster|captions)":"([^"]+)"/g)) yield id!;
    }
  }
}
