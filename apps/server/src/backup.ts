import { copyFile, link, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Readable } from "node:stream";
import Database from "better-sqlite3";
import yazl from "yazl";
import type { Sqlite } from "./db/database.ts";

/**
 * Every copy is a folder with the date, with the database and the list of the media it needs. The media are
 * kept once for all the copies, in `media`: they are named by their content, so they never change.
 */
const DATABASE = "app.db";
const MEDIA_LIST = "media.json";
const MEDIA = "media";
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Copies of the last days, and one of each of the weeks before them. */
export type Kept = { daily: number; weekly: number };
const USUAL: Kept = { daily: 7, weekly: 4 };

export type Backup = { name: string; createdAt: Date; size: number; media: number };

const pathOf = (sha256: string) => join(sha256.slice(0, 2), sha256);
const exists = (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  );

/** One a day: another one takes the place of the one of that day. */
export async function makeBackup(options: {
  sqlite: Sqlite;
  /** Folder with the media of the server. */
  media: string;
  folder: string;
  now: Date;
  keep?: Kept;
}): Promise<{ name: string; size: number }> {
  const { sqlite, media, folder, now, keep = USUAL } = options;
  const name = dayOf(now);
  const target = join(folder, name);

  // Until it is whole it has another name, so that half a copy is never taken for a good one.
  const partial = `${target}.partial`;
  await rm(partial, { recursive: true, force: true });
  await mkdir(partial, { recursive: true });
  await sqlite.backup(join(partial, DATABASE));
  const needed = checkDatabase(join(partial, DATABASE));
  const kept: string[] = [];
  for (const sha256 of needed) {
    if (await place(join(media, pathOf(sha256)), join(folder, MEDIA, pathOf(sha256)))) kept.push(sha256);
  }
  await writeFile(join(partial, MEDIA_LIST), JSON.stringify(kept));
  await rm(target, { recursive: true, force: true });
  await rename(partial, target);
  await removeOld(folder, keep);
  return { name, size: (await stat(join(target, DATABASE))).size };
}

/** By the clock of the server, as whoever looks for the copy of a day knows it. */
const dayOf = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");

/** A copy as a file, with the same folders that it has here: to go back to it, it is opened in their place. */
export async function backupFile(folder: string, name: string): Promise<Readable | null> {
  const media = await mediaOf(folder, name);
  if (!DAY.test(name) || !media) return null;
  const zip = new yazl.ZipFile();
  const output = zip.outputStream as Readable;
  zip.on("error", (error: Error) => output.destroy(error));
  zip.addFile(join(folder, name, DATABASE), `${name}/${DATABASE}`);
  zip.addFile(join(folder, name, MEDIA_LIST), `${name}/${MEDIA_LIST}`);
  for (const sha256 of media) {
    const path = pathOf(sha256);
    // They are pictures and videos, that do not get any smaller.
    zip.addFile(join(folder, MEDIA, path), `${MEDIA}/${path.replaceAll("\\", "/")}`, { compress: false });
  }
  zip.end();
  return output;
}

/** The last one first. */
export async function listBackups(folder: string): Promise<Backup[]> {
  const names = (await readdir(folder).catch(() => [])).filter((name) => DAY.test(name));
  const backups = await Promise.all(
    names.map(async (name) => {
      const info = await stat(join(folder, name, DATABASE)).catch(() => null);
      const media = await mediaOf(folder, name);
      return info ? [{ name, createdAt: info.mtime, size: info.size, media: media?.length ?? 0 }] : [];
    }),
  );
  return backups.flat().sort((a, b) => b.name.localeCompare(a.name));
}

/**
 * Puts a copy in the place of what there is, which is set aside. The server has to be stopped. Returns the
 * media that the copy needs and are nowhere to be found.
 */
export async function restoreBackup(options: {
  dataDir: string;
  folder: string;
  name: string;
}): Promise<{ setAside: string; missing: string[] }> {
  const { dataDir, folder, name } = options;
  const prepared = join(dataDir, `${DATABASE}.restoring`);
  await mkdir(dataDir, { recursive: true });
  // Checked before touching anything.
  await copyFile(join(folder, name, DATABASE), prepared);
  let needed: string[];
  try {
    needed = checkDatabase(prepared);
  } catch (error) {
    await rm(prepared, { force: true });
    throw error;
  }

  const missing: string[] = [];
  for (const sha256 of needed) {
    const placed = await place(join(folder, MEDIA, pathOf(sha256)), join(dataDir, MEDIA, pathOf(sha256)));
    if (!placed) missing.push(sha256);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const setAside = join(dataDir, "backups", `before-restore-${stamp}`);
  await mkdir(setAside, { recursive: true });
  for (const suffix of ["", "-wal", "-shm"]) {
    const current = join(dataDir, `${DATABASE}${suffix}`);
    if (await exists(current)) await rename(current, join(setAside, `${DATABASE}${suffix}`));
  }
  await rename(prepared, join(dataDir, DATABASE));
  return { setAside, missing };
}

/** The last days, and the last copy of each of the weeks before them. Newest first. */
export function keptBackups(names: readonly string[], keep = USUAL): string[] {
  const sorted = [...names].sort().reverse();
  const daily = sorted.slice(0, keep.daily);
  const weeks = new Set(daily.map(weekOf));
  const weekly = sorted.slice(keep.daily).filter((name) => {
    const week = weekOf(name);
    if (weeks.has(week)) return false;
    weeks.add(week);
    return true;
  });
  return [...daily, ...weekly.slice(0, keep.weekly)];
}

/** Weeks since a Monday, the same number from Monday to Sunday. */
const weekOf = (day: string) => Math.floor((Date.parse(day) / 86_400_000 + 3) / 7);

async function removeOld(folder: string, keep: Kept) {
  const names = (await readdir(folder)).filter((name) => DAY.test(name));
  const kept = keptBackups(names, keep);
  for (const name of names) {
    if (!kept.includes(name)) await rm(join(folder, name), { recursive: true, force: true });
  }
  const lists = await Promise.all(kept.map((name) => mediaOf(folder, name)));
  // Without knowing what a copy needs, nothing is thrown away.
  if (lists.some((list) => list === null)) return;
  const needed = new Set(lists.flatMap((list) => list ?? []));
  const entries = await readdir(join(folder, MEDIA), { recursive: true, withFileTypes: true }).catch(
    () => [],
  );
  for (const entry of entries) {
    if (entry.isFile() && !needed.has(entry.name))
      await rm(join(entry.parentPath, entry.name), { force: true });
  }
}

async function mediaOf(folder: string, name: string): Promise<string[] | null> {
  try {
    return JSON.parse(await readFile(join(folder, name, MEDIA_LIST), "utf8")) as string[];
  } catch {
    return null;
  }
}

/** Fails if the database is damaged. Returns the media it has. */
function checkDatabase(path: string): string[] {
  const database = new Database(path);
  try {
    // A single file, without the ones that go along with an open database.
    database.pragma("journal_mode = DELETE");
    const result = database.pragma("quick_check", { simple: true });
    if (result !== "ok") throw new Error(`The copy is damaged: ${String(result)}`);
    const hasSources = database.prepare("select 1 from sqlite_master where name = 'work_sources'").get();
    const sources = hasSources ? " union select sha256 from work_sources" : "";
    return database.prepare<[], string>(`select sha256 from assets${sources}`).pluck().all();
  } finally {
    database.close();
  }
}

/** Puts a file where it is needed. In the same disk it takes no more space. */
async function place(from: string, to: string): Promise<boolean> {
  if (await exists(to)) return true;
  if (!(await exists(from))) return false;
  await mkdir(dirname(to), { recursive: true });
  try {
    await link(from, to);
  } catch {
    await copyFile(from, `${to}.partial`);
    await rename(`${to}.partial`, to);
  }
  return true;
}
