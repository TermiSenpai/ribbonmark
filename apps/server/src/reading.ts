import type { PositionInput, ReaderSettings, ReaderSettingsByScope } from "@app/api-contract";
import { and, eq } from "drizzle-orm";
import type { Db, Transaction } from "./db/database.ts";
import { chapters, readerSettings, readingPositions, readingResets, users } from "./db/schema.ts";
import { createId } from "./ids.ts";

/** Until accounts exist, everything read on this server belongs to one person. */
export function localUserId(db: Db): string {
  const existing = db.select().from(users).get();
  if (existing) return existing.id;
  const id = createId();
  db.insert(users).values({ id, name: "local", createdAt: new Date() }).run();
  return id;
}

export function savePosition(
  db: Db,
  userId: string,
  chapterId: string,
  input: PositionInput,
): "saved" | "notFound" | "invalid" {
  const chapter = db.select({ id: chapters.id }).from(chapters).where(eq(chapters.id, chapterId)).get();
  if (!chapter) return "notFound";
  if (input.locator.chapterId !== chapterId) return "invalid";

  const readAt = new Date(Math.min(Date.parse(input.readAt), Date.now()));
  const key = and(eq(readingPositions.userId, userId), eq(readingPositions.chapterId, chapterId));
  const reset = db
    .select()
    .from(readingResets)
    .where(and(eq(readingResets.userId, userId), eq(readingResets.chapterId, chapterId)))
    .get();
  // It comes late, from before the work was started again.
  if (reset && readAt <= reset.resetAt) return "saved";
  db.transaction((tx) => {
    const current = tx.select().from(readingPositions).where(key).get();
    const finishedAt = current?.finishedAt ?? (input.finished ? readAt : null);
    if (!current) {
      tx.insert(readingPositions)
        .values({ userId, chapterId, locator: input.locator, readAt, finishedAt })
        .run();
    } else if (readAt >= current.readAt) {
      tx.update(readingPositions).set({ locator: input.locator, readAt, finishedAt }).where(key).run();
    } else if (finishedAt !== current.finishedAt) {
      tx.update(readingPositions).set({ finishedAt }).where(key).run();
    }
  });
  return "saved";
}

/** As if they had never been opened. Another device may send later the place it had. */
export function forgetPlaces(tx: Transaction, userId: string, chapterIds: string[]) {
  const resetAt = new Date();
  for (const chapterId of chapterIds) {
    const key = and(eq(readingPositions.userId, userId), eq(readingPositions.chapterId, chapterId));
    if (tx.delete(readingPositions).where(key).run().changes === 0) continue;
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

export function saveReaderSettings(db: Db, userId: string, scope: string, values: ReaderSettings) {
  db.insert(readerSettings)
    .values({ userId, scope, values })
    .onConflictDoUpdate({ target: [readerSettings.userId, readerSettings.scope], set: { values } })
    .run();
}
