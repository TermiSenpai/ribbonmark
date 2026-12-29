import { createHash, randomBytes } from "node:crypto";
import type { Device, DeviceSession } from "@app/api-contract";
import { and, desc, eq, lt, ne } from "drizzle-orm";
import type { Db } from "../db/database.ts";
import { libraryAccess, sessions, users } from "../db/schema.ts";
import { createId } from "../ids.ts";
import type { Viewer } from "./access.ts";

const DAY_MS = 86_400_000;
/** Without using it. Every visit starts the count again. */
const KEPT_MS = 90 * DAY_MS;
export const KEPT_SECONDS = KEPT_MS / 1000;
/** The browser forgets it on closing. This is for the one that is never closed. */
const SHORT_MS = DAY_MS;
/** So that not every picture writes in the database. */
const TOUCH_MS = 5 * 60_000;

export const newToken = () => randomBytes(32).toString("base64url");
const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");
const lastsFor = (kept: boolean) => (kept ? KEPT_MS : SHORT_MS);

/** Returns what the browser has to keep. */
export function openSession(
  db: Db,
  userId: string,
  { device, keep, now = new Date() }: { device: Device; keep: boolean; now?: Date },
): string {
  const token = newToken();
  db.delete(sessions).where(lt(sessions.expiresAt, now)).run();
  db.insert(sessions)
    .values({
      id: createId(),
      userId,
      tokenHash: hashOf(token),
      device,
      kept: keep,
      createdAt: now,
      lastSeenAt: now,
      expiresAt: new Date(now.getTime() + lastsFor(keep)),
    })
    .run();
  db.update(users).set({ lastSeenAt: now }).where(eq(users.id, userId)).run();
  return token;
}

/** Who a token belongs to. `renew` when the browser has to be told to keep it for longer. */
export function findSession(
  db: Db,
  token: string,
  now = new Date(),
): { viewer: Viewer; renew: boolean } | null {
  const found = db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, hashOf(token)))
    .get();
  if (!found || found.session.expiresAt <= now) return null;
  const { session, user } = found;
  const isStale = now.getTime() - session.lastSeenAt.getTime() >= TOUCH_MS;
  if (isStale) {
    const expiresAt = new Date(now.getTime() + lastsFor(session.kept));
    db.update(sessions).set({ lastSeenAt: now, expiresAt }).where(eq(sessions.id, session.id)).run();
    db.update(users).set({ lastSeenAt: now }).where(eq(users.id, user.id)).run();
  }
  return { viewer: viewerOf(db, user, session.id), renew: isStale && session.kept };
}

/** Somebody, and what they can see now. */
export function viewerOf(db: Db, user: typeof users.$inferSelect, sessionId: string): Viewer {
  const { id, name, role } = user;
  const libraryIds =
    role === "admin"
      ? null
      : db
          .select({ id: libraryAccess.libraryId })
          .from(libraryAccess)
          .where(eq(libraryAccess.userId, id))
          .all()
          .map((library) => library.id);
  return { id, name, role, sessionId, libraryIds, maxAge: role === "child" ? (user.maxAge ?? 0) : null };
}

/** The one that is asking goes first, and then the last ones used. */
export function listSessions(db: Db, viewer: Viewer, now = new Date()): DeviceSession[] {
  return db
    .select()
    .from(sessions)
    .where(eq(sessions.userId, viewer.id))
    .orderBy(desc(sessions.lastSeenAt))
    .all()
    .filter(({ expiresAt }) => expiresAt > now)
    .map(({ id, device, lastSeenAt }) => ({
      id,
      device,
      lastSeenAt: lastSeenAt.toISOString(),
      current: id === viewer.sessionId,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current));
}

export const closeSession = (db: Db, userId: string, id: string) =>
  db
    .delete(sessions)
    .where(and(eq(sessions.id, id), eq(sessions.userId, userId)))
    .run().changes > 0;

/** All of them, or all but one. */
export const closeSessions = (db: Pick<Db, "delete">, userId: string, but?: string) =>
  db
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), but === undefined ? undefined : ne(sessions.id, but)))
    .run();

export const deviceKind = (db: Db, sessionId: string): Device["type"] | null =>
  db.select({ device: sessions.device }).from(sessions).where(eq(sessions.id, sessionId)).get()?.device
    .type ?? null;

/** Longest names first: every browser says that it is also some of the others. */
const BROWSERS: [name: string, sign: RegExp][] = [
  ["Edge", /\bEdg(?:e|A|iOS)?\//],
  ["Opera", /\bOPR\//],
  ["Samsung Internet", /\bSamsungBrowser\//],
  ["Vivaldi", /\bVivaldi\//],
  ["Firefox", /\b(?:Firefox|FxiOS)\//],
  ["Chrome", /\b(?:Chrome|CriOS|Chromium)\//],
  ["Safari", /\bSafari\//],
];

export function deviceOf(userAgent = ""): Device {
  const isTablet =
    /\b(?:iPad|Tablet)\b/.test(userAgent) || (/Android/.test(userAgent) && !/Mobile/.test(userAgent));
  const isPhone = /\b(?:Mobile|iPhone|iPod)\b/.test(userAgent);
  return {
    type: isTablet ? "tablet" : isPhone ? "phone" : "computer",
    browser: BROWSERS.find(([, sign]) => sign.test(userAgent))?.[0] ?? null,
  };
}
