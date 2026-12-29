import type { Notice, NoticeAddress, NoticeStatus, Preferences } from "@app/api-contract";
import { and, asc, eq, gt, max, ne } from "drizzle-orm";
import { generateVAPIDKeys, sendNotification } from "web-push";
import type { Viewer } from "./accounts/access.ts";
import { viewerOf } from "./accounts/sessions.ts";
import type { Db } from "./db/database.ts";
import {
  chapters,
  importFiles,
  imports,
  noticeDevices,
  readingSessions,
  sessions,
  users,
} from "./db/schema.ts";
import { listWorks } from "./library/queries.ts";
import { getPreferences } from "./organization.ts";
import { Refusal } from "./refusal.ts";
import { getSetting, saveSetting } from "./settings.ts";

const MINUTE_MS = 60_000;
/** A service that fails is not asked every minute. */
const PAUSE_MS = 10 * MINUTE_MS;
/** What was collected during the night is not told at dawn. */
const DIGEST_HOUR = 9;
const NAMED_WORKS = 3;
const TIMEOUT_MS = 15_000;
/** Services want somebody to write to, and nobody's address has to be given to them. */
const SUBJECT = "mailto:nobody@example.com";
/** The ones of the browsers. No other address is written to: it could be one of the house. */
const SERVICES = [
  "fcm.googleapis.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
] as const;

/** For how long each one is worth something, in seconds. */
const LASTS: Record<Notice["type"], number> = {
  welcome: 600,
  download: 3600,
  reminder: 3600,
  import: 86_400,
  chapters: 3 * 86_400,
};

type Device = typeof noticeDevices.$inferSelect;
export type Send = (address: Pick<Device, "endpoint" | "keys">, notice: Notice) => Promise<void>;
type Options = {
  db: Db;
  onError: (error: Error) => void;
  /** The tests do not write to anybody. */
  send?: Send | undefined;
};

/** Tells the devices that want to know. Nothing leaves this server until somebody asks for it on one of them. */
export class Notifier {
  private readonly db: Db;
  private readonly onError: Options["onError"];
  private readonly send: Send;
  private timer: NodeJS.Timeout | undefined;
  private working: Promise<void> | null = null;
  private readonly paused = new Map<string, number>();

  constructor({ db, onError, send }: Options) {
    this.db = db;
    this.onError = onError;
    this.send = send ?? ((address, notice) => this.push(address, notice));
  }

  start() {
    this.timer = setInterval(() => {
      this.working ??= this.check()
        .catch(this.onError)
        .finally(() => {
          this.working = null;
        });
    }, MINUTE_MS);
    this.timer.unref();
  }

  async stop() {
    clearInterval(this.timer);
    await this.working;
  }

  status({ sessionId }: Viewer): NoticeStatus {
    const device = this.db
      .select({ endpoint: noticeDevices.endpoint })
      .from(noticeDevices)
      .where(eq(noticeDevices.sessionId, sessionId))
      .get();
    return { publicKey: this.keys().publicKey, endpoint: device?.endpoint ?? null };
  }

  /** The first notice says that they work. */
  receive({ id: userId, sessionId }: Viewer, { endpoint, keys, timeZone }: NoticeAddress) {
    if (!isService(endpoint) || !isTimeZone(timeZone)) throw new Refusal("request.invalid");
    const { db } = this;
    const isNew = !db.select().from(noticeDevices).where(eq(noticeDevices.sessionId, sessionId)).get();
    const now = new Date();
    // Whoever used the browser before does not receive anything else in it.
    db.delete(noticeDevices)
      .where(and(eq(noticeDevices.endpoint, endpoint), ne(noticeDevices.sessionId, sessionId)))
      .run();
    const address = { endpoint, keys, timeZone };
    db.insert(noticeDevices)
      .values({ sessionId, userId, ...address, chaptersAt: now, importsAt: now })
      .onConflictDoUpdate({ target: noticeDevices.sessionId, set: address })
      .run();
    if (isNew) void this.tell({ sessionId, endpoint, keys }, { type: "welcome" });
  }

  forget(sessionId: string) {
    this.db.delete(noticeDevices).where(eq(noticeDevices.sessionId, sessionId)).run();
  }

  /** Each device is told what it does not know yet, if this is a good moment for it. */
  async check(now = new Date()) {
    const devices = this.db
      .select({ device: noticeDevices, user: users })
      .from(noticeDevices)
      .innerJoin(users, eq(users.id, noticeDevices.userId))
      .innerJoin(sessions, eq(sessions.id, noticeDevices.sessionId))
      .where(gt(sessions.expiresAt, new Date()))
      .all();
    for (const { device, user } of devices) {
      if ((this.paused.get(device.sessionId) ?? 0) > now.getTime()) continue;
      const wants = getPreferences(this.db, user.id);
      const clock = clockOf(device.timeZone, now);
      if (isQuiet(wants, clock.hour)) continue;
      const viewer = viewerOf(this.db, user, device.sessionId);
      for (const look of [this.failedImport, this.newChapters, this.reminder]) {
        const found = look.call(this, device, viewer, wants, clock);
        if (!found) continue;
        if (!(await this.tell(device, found.notice, now))) break;
        this.db
          .update(noticeDevices)
          .set(found.known)
          .where(eq(noticeDevices.sessionId, device.sessionId))
          .run();
      }
    }
  }

  private failedImport(device: Device, viewer: Viewer, wants: Preferences): Found {
    if (wants.noticesImports === false) return null;
    const failed = this.db
      .select()
      .from(imports)
      .where(
        and(
          eq(imports.userId, viewer.id),
          eq(imports.state, "failed"),
          gt(imports.updatedAt, device.importsAt),
        ),
      )
      .orderBy(asc(imports.updatedAt))
      .get();
    if (!failed) return null;
    const file = this.db.select().from(importFiles).where(eq(importFiles.importId, failed.id)).get();
    return {
      notice: { type: "import", importId: failed.id, name: failed.source?.title ?? file?.name ?? "" },
      known: { importsAt: failed.updatedAt },
    };
  }

  private newChapters(device: Device, viewer: Viewer, wants: Preferences, { day, hour }: Clock): Found {
    if (wants.noticesChapters === false) return null;
    const isDaily = wants.noticesDaily !== false;
    if (isDaily && (device.chaptersDay === day || hour < DIGEST_HOUR)) return null;
    // Looking at the whole library every minute would be too much.
    const last = this.db
      .select({ at: max(chapters.createdAt) })
      .from(chapters)
      .get()?.at;
    if (!last || last <= device.chaptersAt) return null;

    const since = Math.max(device.chaptersAt.getTime(), Date.parse(wants.updatesSeenAt ?? "") || 0);
    const found = listWorks(this.db, viewer).flatMap((work) => {
      const isFollowed = work.reading !== null && work.state !== "paused" && work.state !== "dropped";
      // The last one goes first.
      const fresh = work.newChapters.filter(({ addedAt }) => Date.parse(addedAt) > since);
      const first = fresh.at(-1);
      if (!isFollowed || !first) return [];
      const { id: workId, title } = work;
      return [{ count: fresh.length, workId, title, chapterId: first.id, number: first.number }];
    });
    if (found.length === 0) return null;
    return {
      notice: {
        type: "chapters",
        chapters: found.reduce((sum, { count }) => sum + count, 0),
        works: found.length,
        first: found.slice(0, NAMED_WORKS).map(({ count: _, ...work }) => work),
      },
      known: { chaptersAt: last, chaptersDay: day },
    };
  }

  private reminder(device: Device, viewer: Viewer, wants: Preferences, { day, hour }: Clock): Found {
    // Past its hour it is no use: the server may have been off.
    if (wants.reminderAt == null || wants.reminderAt !== hour || device.reminderDay === day) return null;
    const hasRead = this.db
      .select()
      .from(readingSessions)
      .where(and(eq(readingSessions.userId, viewer.id), eq(readingSessions.day, day)))
      .get();
    if (hasRead) return null;
    const [work] = listWorks(this.db, viewer)
      .filter(({ state, reading, next }) => state === "reading" && reading !== null && next !== null)
      .sort((a, b) => b.reading!.readAt.localeCompare(a.reading!.readAt));
    const reading = work ? { title: work.title, chapterId: work.next!.id, number: work.next!.number } : null;
    return { notice: { type: "reminder", reading }, known: { reminderDay: day } };
  }

  /** False when it has to be tried again. */
  private async tell(
    device: Pick<Device, "sessionId" | "endpoint" | "keys">,
    notice: Notice,
    now = new Date(),
  ): Promise<boolean> {
    try {
      await this.send(device, notice);
      return true;
    } catch (error) {
      const { statusCode = 0 } = error as { statusCode?: number };
      if (statusCode === 404 || statusCode === 410) {
        // Its browser does not want them any more.
        this.forget(device.sessionId);
        return false;
      }
      if (statusCode >= 400 && statusCode < 500 && statusCode !== 429) {
        // Sending the same would give the same answer.
        this.onError(error as Error);
        return true;
      }
      this.paused.set(device.sessionId, now.getTime() + PAUSE_MS);
      return false;
    }
  }

  private async push({ endpoint, keys }: Pick<Device, "endpoint" | "keys">, notice: Notice) {
    await sendNotification({ endpoint, keys }, JSON.stringify(notice), {
      vapidDetails: { subject: SUBJECT, ...this.keys() },
      TTL: LASTS[notice.type],
      // One that has not arrived yet is replaced by the next one of its kind.
      topic: notice.type,
      timeout: TIMEOUT_MS,
    });
  }

  private keys() {
    const known = getSetting(this.db, "noticeKeys");
    if (known) return known;
    const keys = generateVAPIDKeys();
    saveSetting(this.db, "noticeKeys", keys);
    return keys;
  }
}

/** What to say, and what the device knows after it. */
type Found = { notice: Notice; known: Partial<Device> } | null;
type Clock = { day: string; hour: number };

const isService = (endpoint: string) => {
  const { protocol, hostname, port } = new URL(endpoint);
  const isKnown = SERVICES.some((service) => hostname === service || hostname.endsWith(`.${service}`));
  return protocol === "https:" && port === "" && isKnown;
};

function isTimeZone(timeZone: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return true;
  } catch {
    return false;
  }
}

function clockOf(timeZone: string, now: Date): Clock {
  const parts = new Intl.DateTimeFormat("en-CA", {
    ...{ timeZone, hourCycle: "h23" },
    ...{ year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit" },
  }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return { day: `${part("year")}-${part("month")}-${part("day")}`, hour: Number(part("hour")) };
}

/** From one hour to another, which is usually of the next day. */
export function isQuiet({ quietHours }: Pick<Preferences, "quietHours">, hour: number): boolean {
  if (!quietHours) return false;
  const { from, to } = quietHours;
  return from <= to ? hour >= from && hour < to : hour >= from || hour < to;
}
