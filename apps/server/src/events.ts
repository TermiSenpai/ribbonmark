import type { EventCode, EventLevel, ServerEvent } from "@app/api-contract";
import { desc, lt, sql } from "drizzle-orm";
import type { Db } from "./db/database.ts";
import { events } from "./db/schema.ts";

const KEPT_MS = 90 * 86_400_000;
const MAX_EVENTS = 2000;

const LEVELS: Partial<Record<EventCode, EventLevel>> = {
  "server.failed": "error",
  "account.refused": "warning",
  "account.blocked": "warning",
  "folder.failed": "warning",
  "backup.failed": "error",
  "maintenance.failed": "error",
  "import.failed": "error",
  "extension.failed": "warning",
};

/** What happens in the server, for whoever administers it. */
export class EventLog {
  private readonly db: Db;
  constructor(db: Db) {
    this.db = db;
  }

  add(code: EventCode, { amount, detail }: { amount?: number; detail?: string } = {}) {
    this.db
      .insert(events)
      .values({
        at: new Date(),
        code,
        level: LEVELS[code] ?? "info",
        amount: amount ?? null,
        detail: detail?.slice(0, 500) ?? null,
      })
      .run();
  }

  /** As text, to send it to whoever helps. The first one goes first. */
  asText(): string {
    return this.list()
      .reverse()
      .map(({ at, level, code, amount, detail }) =>
        [at, level.padEnd(7), code, amount, detail].filter((part) => part !== null).join(" "),
      )
      .map((line) => `${line}\n`)
      .join("");
  }

  /** The last one first. */
  list(): ServerEvent[] {
    return this.db
      .select()
      .from(events)
      .orderBy(desc(events.id))
      .limit(MAX_EVENTS)
      .all()
      .map(({ at, ...event }) => ({ ...event, at: at.toISOString() }));
  }

  forgetOld(now: Date) {
    this.db
      .delete(events)
      .where(lt(events.at, new Date(now.getTime() - KEPT_MS)))
      .run();
    this.db.run(sql`delete from events where id <= (select max(id) from events) - ${MAX_EVENTS}`);
  }
}
