import { createHash, randomInt } from "node:crypto";
import type { NewReadingApp, ReadingApp } from "@app/api-contract";
import { and, asc, eq } from "drizzle-orm";
import type { Viewer } from "../accounts/access.ts";
import { nameKeyOf } from "../accounts/people.ts";
import { viewerOf } from "../accounts/sessions.ts";
import type { Db } from "../db/database.ts";
import { readingApps, users } from "../db/schema.ts";
import { createId } from "../ids.ts";
import { Refusal } from "../refusal.ts";

/** Without the ones that look like others: it is copied by hand to a phone or to a reader of electronic ink. */
const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
const GROUPS = 5;
const TOUCH_MS = 5 * 60_000;

const hashOf = (key: string) =>
  createHash("sha256")
    .update(key.toLowerCase().replace(/[^a-z0-9]/g, ""))
    .digest("hex");
const describe = ({ id, name, createdAt, lastUsedAt }: typeof readingApps.$inferSelect): ReadingApp => ({
  id,
  name,
  createdAt: createdAt.toISOString(),
  lastUsedAt: lastUsedAt?.toISOString() ?? null,
});

export const listReadingApps = (db: Db, userId: string): ReadingApp[] =>
  db
    .select()
    .from(readingApps)
    .where(eq(readingApps.userId, userId))
    .orderBy(asc(readingApps.createdAt))
    .all()
    .map(describe);

export function addReadingApp(db: Db, userId: string, name: string): NewReadingApp {
  const group = () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
  const key = Array.from({ length: GROUPS }, group).join("-");
  const row = db
    .insert(readingApps)
    .values({ id: createId(), userId, name, keyHash: hashOf(key), createdAt: new Date() })
    .returning()
    .get();
  return { ...describe(row), key };
}

export function removeReadingApp(db: Db, userId: string, id: string) {
  const { changes } = db
    .delete(readingApps)
    .where(and(eq(readingApps.id, id), eq(readingApps.userId, userId)))
    .run();
  if (changes === 0) throw new Refusal("notFound");
}

/** Whose the key is, if the name goes with it. */
export function findReader(db: Db, name: string, key: string, now = new Date()): Viewer | null {
  const found = db
    .select({ app: readingApps, user: users })
    .from(readingApps)
    .innerJoin(users, eq(users.id, readingApps.userId))
    .where(eq(readingApps.keyHash, hashOf(key)))
    .get();
  if (!found || found.user.nameKey !== nameKeyOf(name)) return null;
  const { app, user } = found;
  if (now.getTime() - (app.lastUsedAt?.getTime() ?? 0) >= TOUCH_MS) {
    db.update(readingApps).set({ lastUsedAt: now }).where(eq(readingApps.id, app.id)).run();
  }
  return viewerOf(db, user, `reading-app/${app.id}`);
}
