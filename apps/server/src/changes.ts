import { and, eq } from "drizzle-orm";
import type { Db, Transaction } from "./db/database.ts";
import { changes } from "./db/schema.ts";

/**
 * When something was done, by the clock of the device, which may have been without connection. A clock that is
 * ahead cannot win over what comes later.
 */
export function changedAt(header: string | string[] | undefined, now = Date.now()): Date {
  const at = Date.parse(String(header));
  return new Date(Number.isNaN(at) ? now : Math.min(at, now));
}

/**
 * The last change wins, whatever order they arrive in. Writes down this one, or returns false if there is a
 * later one. It also remembers what was deleted, so that an old device does not bring it back.
 */
export function isLastChange(tx: Db | Transaction, userId: string, what: string, at: Date): boolean {
  const key = and(eq(changes.userId, userId), eq(changes.what, what));
  const last = tx.select().from(changes).where(key).get();
  if (last && last.changedAt > at) return false;
  tx.insert(changes)
    .values({ userId, what, changedAt: at })
    .onConflictDoUpdate({ target: [changes.userId, changes.what], set: { changedAt: at } })
    .run();
  return true;
}
