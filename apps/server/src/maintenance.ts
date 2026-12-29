import { readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { type EventCode, type Task, type TaskKind, taskKinds } from "@app/api-contract";
import { eq, inArray, lt, sql } from "drizzle-orm";
import { listBackups, makeBackup } from "./backup.ts";
import { purgeTrash } from "./creating/trash.ts";
import type { Db, Sqlite } from "./db/database.ts";
import { assets, tasks, workSources, works } from "./db/schema.ts";
import type { EventLog } from "./events.ts";
import type { Catalogs } from "./extensions/catalogs.ts";
import type { Imports } from "./importing/imports.ts";
import type { AssetStore } from "./library/asset-store.ts";
import type { LinkedWorks } from "./library/linked-works.ts";
import { Refusal } from "./refusal.ts";
import { getSetting } from "./settings.ts";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** Time to undo a deletion, or to use a file that was just sent. */
const UNUSED_FOR_MS = 7 * 24 * HOUR_MS;

type Options = {
  db: Db;
  sqlite: Sqlite;
  store: AssetStore;
  imports: Imports;
  linkedWorks: LinkedWorks;
  catalogs: Pick<Catalogs, "isDue" | "refresh">;
  events: EventLog;
  backups: string;
  onError: (error: Error, task: string) => void;
};

const FAILED: Record<TaskKind, EventCode> = {
  folders: "folder.failed",
  backup: "backup.failed",
  trash: "maintenance.failed",
  media: "maintenance.failed",
  catalogs: "extension.failed",
};

/**
 * What the server does by itself: looking at the linked folders, a copy of everything once a day, and after
 * it, throwing away what nobody needs.
 */
export class Maintenance {
  private readonly options: Options;
  private timer: NodeJS.Timeout | undefined;
  private queue: Promise<void> = Promise.resolve();
  /** Apart, because whoever opens the app does not wait for a copy. */
  private folders: Promise<void> = Promise.resolve();
  /** Apart too: other places can take as long as they want. */
  private catalogs: Promise<void> = Promise.resolve();
  private isBusy = false;
  private isLooking = false;
  private isStopped = false;
  /** A copy that failed is not tried again every minute. */
  private notBefore = 0;

  constructor(options: Options) {
    this.options = options;
    // The server was stopped in the middle.
    options.db
      .update(tasks)
      .set({ state: "failed", error: "server.unexpected", finishedAt: new Date() })
      .where(eq(tasks.state, "running"))
      .run();
  }

  /** Looks every minute whether there is something to do: a computer that sleeps loses count of the hours. */
  start() {
    this.timer = setInterval(() => void this.check(), MINUTE_MS);
    this.timer.unref();
    void this.check();
  }

  /** Waits for what is being done. */
  async stop() {
    clearInterval(this.timer);
    this.isStopped = true;
    await Promise.all([this.folders, this.catalogs, this.queue]);
  }

  list(): Task[] {
    const rows = new Map(
      this.options.db
        .select()
        .from(tasks)
        .all()
        .map((row) => [row.kind, row]),
    );
    return taskKinds.flatMap((kind) => {
      const row = rows.get(kind);
      if (!row) return [];
      const { startedAt, finishedAt, ...task } = row;
      return [{ ...task, startedAt: startedAt.toISOString(), finishedAt: finishedAt?.toISOString() ?? null }];
    });
  }

  /** Does it now. What goes wrong is written down, and does not stop anything else. */
  run(kind: TaskKind, now?: Date): Promise<void> {
    const queue = kind === "folders" || kind === "catalogs" ? kind : "queue";
    this[queue] = this[queue].then(() => this.attempt(kind, now));
    return this[queue];
  }

  private async check(now = new Date()) {
    this.lookAtCatalogs(now);
    if (this.isBusy) return;
    this.isBusy = true;
    try {
      const { checkFoldersEvery } = getSetting(this.options.db, "server");
      const last = this.lastOf("folders")?.startedAt.getTime() ?? 0;
      if (checkFoldersEvery > 0 && now.getTime() - last >= checkFoldersEvery * MINUTE_MS)
        await this.run("folders", now);
      if (await this.needsBackup(now)) {
        // The copy goes first: what is thrown away today is still in it.
        for (const kind of ["backup", "trash", "media"] as const) await this.run(kind, now);
      }
    } finally {
      this.isBusy = false;
    }
  }

  /** Without waiting: it can take longer than what is left until the next look. */
  private lookAtCatalogs(now: Date) {
    if (this.isLooking || !this.options.catalogs.isDue(now)) return;
    this.isLooking = true;
    void this.run("catalogs", now).finally(() => {
      this.isLooking = false;
    });
  }

  private async needsBackup(now: Date): Promise<boolean> {
    if (now.getTime() < this.notBefore) return false;
    const [last] = await listBackups(this.options.backups);
    if (this.isStopped) return false;
    return isBackupDue(last?.createdAt ?? null, now, getSetting(this.options.db, "server").backupHour);
  }

  private lastOf(kind: TaskKind) {
    return this.options.db.select().from(tasks).where(eq(tasks.kind, kind)).get();
  }

  private async attempt(kind: TaskKind, asked: Date | undefined) {
    const now = asked ?? new Date();
    if (this.isStopped) return;
    const { db, events, onError } = this.options;
    const save = (values: Omit<typeof tasks.$inferInsert, "kind">) =>
      db
        .insert(tasks)
        .values({ kind, ...values })
        .onConflictDoUpdate({ target: tasks.kind, set: values })
        .run();
    const startedAt = new Date();
    const running = { amount: null, error: null, finishedAt: null };
    save({ state: "running", startedAt, ...running });
    try {
      const amount = await this.tasks[kind](now, asked === undefined);
      save({ state: "done", startedAt, amount, error: null, finishedAt: new Date() });
    } catch (error) {
      const code = error instanceof Refusal ? error.code : "server.unexpected";
      save({ state: "failed", startedAt, amount: null, error: code, finishedAt: new Date() });
      if (kind === "backup") this.notBefore = now.getTime() + HOUR_MS;
      if (error instanceof Refusal) return;
      onError(error as Error, kind);
      events.add(FAILED[kind], { detail: kind });
    }
  }

  /** Every one tells how much it did. */
  private readonly tasks: Record<TaskKind, (now: Date, isWhole: boolean) => Promise<number>> = {
    folders: async () => {
      const { linkedWorks, events } = this.options;
      const { changed, missing } = await linkedWorks.refresh();
      if (changed > 0) events.add("folder.checked", { amount: changed });
      for (const path of missing) events.add("folder.failed", { detail: path });
      if (missing.length > 0) throw new Refusal("folder.notFound");
      return changed;
    },
    catalogs: (now, isWhole) => this.options.catalogs.refresh(isWhole ? null : now),
    backup: async (now) => {
      const { db, sqlite, store, backups, events } = this.options;
      const { dailyBackups: daily, weeklyBackups: weekly } = getSetting(db, "server");
      const copy = { sqlite, media: store.root, folder: backups, now, keep: { daily, weekly } };
      const { name, size } = await makeBackup(copy);
      events.add("backup.made", { detail: name, amount: size });
      return size;
    },
    trash: async (now) => {
      const { db, imports, events } = this.options;
      const amount = purgeTrash(db, now);
      if (amount > 0) events.add("trash.emptied", { amount });
      await imports.forgetOld(now);
      events.forgetOld(now);
      return amount;
    },
    media: async (now) => {
      const { db, store, events } = this.options;
      const amount = await collectGarbage(db, store, now);
      if (amount > 0) events.add("media.cleaned", { amount });
      return amount;
    },
  };
}

/** There is none since the last time that the clock said the hour of the copies. */
export function isBackupDue(last: Date | null, now: Date, hour: number): boolean {
  const due = new Date(now);
  due.setHours(hour, 0, 0, 0);
  if (due > now) due.setDate(due.getDate() - 1);
  return !last || last < due;
}

/**
 * Deletes the media of works written here that no text uses, and the files that belong to no work. Tells how
 * many files were deleted.
 */
export async function collectGarbage(db: Db, store: AssetStore, now: Date): Promise<number> {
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
  let deleted = 0;
  for (const entry of entries) {
    const [sha256 = ""] = entry.name.split(".");
    if (!entry.isFile() || known.has(sha256)) continue;
    const path = join(entry.parentPath, entry.name);
    const info = await stat(path).catch(() => null);
    // A recent one may still be arriving.
    if (!info || now.getTime() - info.mtimeMs <= HOUR_MS) continue;
    await rm(path, { force: true });
    deleted += 1;
  }
  return deleted;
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
