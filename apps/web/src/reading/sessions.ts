import { ApiError, type SessionInput, sessionInputSchema } from "@app/api-contract";

const PREFIX = "session:";
type Send = (id: string, session: SessionInput, options?: { keepalive?: boolean }) => Promise<void>;

/** What has been read is written on the device until the server has it. */
export class SessionStore {
  private readonly storage: Storage;
  private readonly send: Send;

  constructor(storage: Storage, send: Send) {
    this.storage = storage;
    this.send = send;
  }

  async save(id: string, session: SessionInput, options?: { keepalive?: boolean }): Promise<void> {
    const text = JSON.stringify(session);
    try {
      this.storage.setItem(PREFIX + id, text);
    } catch {
      // Storage is full or blocked: the server still gets it.
    }
    try {
      await this.send(id, session, options);
    } catch (error) {
      // Its chapter is gone, for instance: sending it again would give the same answer.
      const isRefused = error instanceof ApiError && ["notFound", "request.invalid"].includes(error.code);
      if (!isRefused) return;
    }
    if (this.storage.getItem(PREFIX + id) === text) this.storage.removeItem(PREFIX + id);
  }

  async sendPending(): Promise<void> {
    await Promise.all(
      this.keys().map((key) => {
        const session = this.read(key);
        if (session) return this.save(key.slice(PREFIX.length), session);
        this.storage.removeItem(key);
        return undefined;
      }),
    );
  }

  /** What was not sent is not wanted any more. */
  clear() {
    for (const key of this.keys()) this.storage.removeItem(key);
  }

  private keys() {
    return Array.from({ length: this.storage.length }, (_, index) => this.storage.key(index)).filter(
      (key) => key?.startsWith(PREFIX) === true,
    ) as string[];
  }

  private read(key: string): SessionInput | null {
    try {
      const session = sessionInputSchema.safeParse(JSON.parse(this.storage.getItem(key) ?? "null"));
      return session.success ? session.data : null;
    } catch {
      return null;
    }
  }
}
