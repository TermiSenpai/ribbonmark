import type { PositionInput, ReaderSettings, ReaderSettingsByScope } from "@app/api-contract";
import { and, eq } from "drizzle-orm";
import type { Db } from "./db/database.ts";
import { chapters, readerSettings, readingPositions, users } from "./db/schema.ts";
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
