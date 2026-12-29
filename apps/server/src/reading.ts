import type { Device, PositionInput, ReaderSettingsByScope, ReaderSettingsChanges } from "@app/api-contract";
import { and, eq } from "drizzle-orm";
import { isLastChange } from "./changes.ts";
import type { Db, Transaction } from "./db/database.ts";
import { chapters, readerSettings, readingPositions, readingResets } from "./db/schema.ts";

export function savePosition(
  db: Db,
  userId: string,
  chapterId: string,
  input: PositionInput,
  device: Device["type"] | null = null,
): "saved" | "notFound" | "invalid" {
  const chapter = db.select({ id: chapters.id }).from(chapters).where(eq(chapters.id, chapterId)).get();
  if (!chapter) return "notFound";
  if (input.locator.chapterId !== chapterId) return "invalid";

  const readAt = new Date(Math.min(Date.parse(input.readAt), Date.now()));
  const key = and(eq(readingPositions.userId, userId), eq(readingPositions.chapterId, chapterId));
  if (wasReset(db, userId, chapterId, readAt)) return "saved";
  db.transaction((tx) => {
    const current = tx.select().from(readingPositions).where(key).get();
    const finishedAt = current?.finishedAt ?? (input.finished ? readAt : null);
    if (!current) {
      tx.insert(readingPositions)
        .values({ userId, chapterId, locator: input.locator, readAt, finishedAt, device })
        .run();
    } else if (readAt >= current.readAt) {
      tx.update(readingPositions)
        .set({ locator: input.locator, readAt, finishedAt, device })
        .where(key)
        .run();
    } else if (finishedAt !== current.finishedAt) {
      tx.update(readingPositions).set({ finishedAt }).where(key).run();
    }
  });
  return "saved";
}

/** What was done at that moment comes late: the chapter went back to not being read after it. */
export function wasReset(tx: Db | Transaction, userId: string, chapterId: string, at: Date): boolean {
  const reset = tx
    .select()
    .from(readingResets)
    .where(and(eq(readingResets.userId, userId), eq(readingResets.chapterId, chapterId)))
    .get();
  return reset !== undefined && at <= reset.resetAt;
}

/** As if they had never been opened. Another device may send later the place it had, or have read since then. */
export function forgetPlaces(tx: Transaction, userId: string, chapterIds: string[], resetAt = new Date()) {
  for (const chapterId of chapterIds) {
    if (wasReset(tx, userId, chapterId, resetAt)) continue;
    const key = and(eq(readingPositions.userId, userId), eq(readingPositions.chapterId, chapterId));
    const place = tx.select().from(readingPositions).where(key).get();
    const isFinishedLater = place?.finishedAt && place.finishedAt > resetAt;
    if (!isFinishedLater && place && place.readAt > resetAt)
      tx.update(readingPositions).set({ finishedAt: null }).where(key).run();
    else if (!isFinishedLater) tx.delete(readingPositions).where(key).run();
    tx.insert(readingResets)
      .values({ userId, chapterId, resetAt })
      .onConflictDoUpdate({ target: [readingResets.userId, readingResets.chapterId], set: { resetAt } })
      .run();
  }
}

export function getReaderSettings(db: Db, userId: string): ReaderSettingsByScope {
  const rows = db.select().from(readerSettings).where(eq(readerSettings.userId, userId)).all();
  return Object.fromEntries(rows.map((row) => [row.scope, row.values]));
}

export function saveReaderSettings(
  db: Db,
  userId: string,
  scope: string,
  changes: ReaderSettingsChanges,
  at = new Date(),
) {
  const last = Object.entries(changes).filter(([name]) =>
    isLastChange(db, userId, `reader:${scope}:${name}`, at),
  );
  const all = { ...getReaderSettings(db, userId)[scope], ...Object.fromEntries(last) };
  const values = Object.fromEntries(Object.entries(all).filter(([, value]) => value !== null));
  db.insert(readerSettings)
    .values({ userId, scope, values })
    .onConflictDoUpdate({ target: [readerSettings.userId, readerSettings.scope], set: { values } })
    .run();
}
