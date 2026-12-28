import { type PositionInput, positionInputSchema } from "@app/api-contract";

const PREFIX = "position:";
type Entry = { position: PositionInput; sent: boolean };
type Send = (chapterId: string, position: PositionInput, options?: { keepalive?: boolean }) => Promise<void>;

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
  async save(position: PositionInput, options?: { keepalive?: boolean }): Promise<boolean> {
    const { chapterId } = position.locator;
    this.write(chapterId, { position, sent: false });
    try {
      await this.send(chapterId, position, options);
    } catch {
      return false;
    }
    if (this.read(chapterId)?.position.readAt === position.readAt)
      this.write(chapterId, { position, sent: true });
    return true;
  }

  async sendPending(): Promise<void> {
    const keys = Array.from({ length: this.storage.length }, (_, index) => this.storage.key(index));
    const pending = keys
      .filter((key) => key?.startsWith(PREFIX))
      .map((key) => this.read(key!.slice(PREFIX.length)))
      .filter((entry) => entry && !entry.sent);
    await Promise.all(pending.map((entry) => this.save(entry!.position)));
  }

  private read(chapterId: string): Entry | null {
    try {
      const entry = JSON.parse(this.storage.getItem(PREFIX + chapterId) ?? "null");
      const position = positionInputSchema.safeParse(entry?.position);
      return position.success ? { position: position.data, sent: entry.sent === true } : null;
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
