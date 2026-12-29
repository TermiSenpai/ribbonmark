import { type PositionInput, positionInputSchema } from "@app/api-contract";
import { isRefused } from "../offline/refused.ts";

const PREFIX = "position:";
type Entry = { position: PositionInput; sent: boolean; workId?: string | undefined };
type Options = { keepalive?: boolean | undefined; workId?: string | undefined };
type Send = (chapterId: string, position: PositionInput, options?: { keepalive: boolean }) => Promise<void>;

/** Every position is written on the device first, so losing the connection never loses the place. */
export class PositionStore {
  private readonly storage: Storage;
  private readonly send: Send;

  constructor(storage: Storage, send: Send) {
    this.storage = storage;
    this.send = send;
  }

  /** `resetAt` is when the chapter went back to not being read: what was saved before is forgotten. */
  latest(
    chapterId: string,
    fromServer: PositionInput | null,
    resetAt: string | null = null,
  ): PositionInput | null {
    const saved = this.read(chapterId)?.position ?? null;
    const isForgotten = saved && resetAt && Date.parse(saved.readAt) <= Date.parse(resetAt);
    const local = isForgotten ? null : saved;
    if (!local || !fromServer) return local ?? fromServer;
    return Date.parse(local.readAt) > Date.parse(fromServer.readAt) ? local : fromServer;
  }

  /** Tells whether the server has it. */
  async save(position: PositionInput, { keepalive = false, workId }: Options = {}): Promise<boolean> {
    const { chapterId } = position.locator;
    this.write(chapterId, { position, sent: false, workId });
    let isSaved = true;
    try {
      await this.send(chapterId, position, { keepalive });
    } catch (error) {
      if (!isRefused(error)) return false;
      isSaved = false;
    }
    if (this.read(chapterId)?.position.readAt === position.readAt)
      this.write(chapterId, { position, sent: true, workId });
    return isSaved;
  }

  /** What the server does not know yet. */
  waiting(): { workId: string | undefined; position: PositionInput }[] {
    const keys = Array.from({ length: this.storage.length }, (_, index) => this.storage.key(index));
    return keys
      .filter((key) => key?.startsWith(PREFIX))
      .map((key) => this.read(key!.slice(PREFIX.length)))
      .filter((entry) => entry !== null)
      .filter(({ sent }) => !sent)
      .map(({ workId, position }) => ({ workId, position }));
  }

  /** Whether that chapter was read here at that moment, and not on another device. */
  isOwn(chapterId: string, readAt: string): boolean {
    const own = this.read(chapterId)?.position.readAt;
    return own !== undefined && Date.parse(own) >= Date.parse(readAt);
  }

  async sendPending(): Promise<void> {
    await Promise.all(this.waiting().map(({ position, workId }) => this.save(position, { workId })));
  }

  private read(chapterId: string): Entry | null {
    try {
      const entry = JSON.parse(this.storage.getItem(PREFIX + chapterId) ?? "null");
      const position = positionInputSchema.safeParse(entry?.position);
      if (!position.success) return null;
      return { position: position.data, sent: entry.sent === true, workId: entry.workId };
    } catch {
      return null;
    }
  }

  private write(chapterId: string, entry: Entry) {
    try {
      this.storage.setItem(PREFIX + chapterId, JSON.stringify(entry));
    } catch {
      // Storage is full or blocked: the server still gets the position.
    }
  }
}
