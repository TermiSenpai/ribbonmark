import { type Annotation, type ApiClient, annotationInputSchema, annotationSchema } from "@app/api-contract";

const PREFIX = "note:";
/** The note as it is now, and the versions of it that were seen here. */
const changedSchema = annotationSchema.extend({ knows: annotationInputSchema.shape.knows });
type Changed = ReturnType<typeof changedSchema.parse>;
type Deleted = { deletedAt?: string | undefined };
/** What the server does not have yet. */
type Pending = Changed | Deleted;
const isDeleted = (pending: Pending): pending is Deleted => !("id" in pending);
const MAX_KNOWN = 100;
type SaveOptions = {
  keepalive?: boolean | undefined;
  /** Date of the version that was changed. */
  over?: string | undefined;
};
type Api = Pick<ApiClient, "saveAnnotation" | "deleteAnnotation">;

/** Changes wait on the device until the server has them, so a note is never lost with the connection. */
export class NoteStore {
  private readonly storage: Storage;
  private readonly api: Api;
  /** For when the storage of the browser is full or blocked. */
  private readonly memory = new Map<string, string>();
  private readonly now: () => Date;
  /** Two versions of a note at once would look like the work of two devices. */
  private readonly sending = new Map<string, Promise<boolean>>();

  constructor(storage: Storage, api: Api, now: () => Date = () => new Date()) {
    this.storage = storage;
    this.api = api;
    this.now = now;
  }

  /** What the server knows, with the changes it does not have yet. */
  merge(fromServer: readonly Annotation[]): Annotation[] {
    const pending = new Map(this.pendingIds().map((id) => [id, this.read(id)]));
    const known = fromServer.map((annotation) => {
      const change = pending.get(annotation.id);
      pending.delete(annotation.id);
      return change === undefined ? annotation : change;
    });
    return [...known, ...pending.values()].flatMap((change) => {
      if (change === undefined || isDeleted(change)) return [];
      const { knows: _, ...annotation }: Changed = change;
      return [annotation];
    });
  }

  /** Tells whether the server has it. */
  save(annotation: Annotation, { keepalive, over }: SaveOptions = {}): Promise<boolean> {
    const before = this.read(annotation.id);
    const seen = before && !isDeleted(before) ? [...(before.knows ?? []), before.updatedAt] : [];
    const knows = [...new Set([...seen, ...(over ? [over] : [])])].slice(-MAX_KNOWN);
    this.write(annotation.id, { ...annotation, knows });
    return this.send(annotation.id, keepalive);
  }

  remove(id: string): Promise<boolean> {
    this.write(id, { deletedAt: this.now().toISOString() });
    return this.send(id);
  }

  async sendPending(): Promise<void> {
    await Promise.all(this.pendingIds().map((id) => this.send(id)));
  }

  private send(id: string, keepalive?: boolean): Promise<boolean> {
    const before = this.sending.get(id);
    const sending = before ? before.then(() => this.sendNow(id, keepalive)) : this.sendNow(id, keepalive);
    this.sending.set(id, sending);
    void sending.then(() => {
      if (this.sending.get(id) === sending) this.sending.delete(id);
    });
    return sending;
  }

  /** It never fails: it says false. */
  private async sendNow(id: string, keepalive = false): Promise<boolean> {
    const pending = this.read(id);
    if (pending === undefined) return true;
    const sent = this.raw(id);
    try {
      if (isDeleted(pending)) await this.api.deleteAnnotation(id, { at: pending.deletedAt });
      else {
        const { chapterId, kind, color, note, anchor, createdAt, updatedAt, knows } = pending;
        const input = { chapterId, kind, color, note, anchor, createdAt, updatedAt, knows };
        await this.api.saveAnnotation(id, input, { keepalive });
      }
    } catch {
      return false;
    }
    if (this.raw(id) === sent) {
      this.memory.delete(id);
      this.storage.removeItem(PREFIX + id);
    }
    return true;
  }

  private pendingIds(): string[] {
    const stored = Array.from({ length: this.storage.length }, (_, index) => this.storage.key(index))
      .filter((key) => key?.startsWith(PREFIX))
      .map((key) => key!.slice(PREFIX.length));
    return [...new Set([...stored, ...this.memory.keys()])];
  }

  private raw(id: string): string | null {
    return this.memory.get(id) ?? this.storage.getItem(PREFIX + id);
  }

  private read(id: string): Pending | undefined {
    try {
      const stored: unknown = JSON.parse(this.raw(id) ?? "");
      // Before there were dates for what was deleted.
      if (stored === null) return {};
      if (typeof stored === "object" && "deletedAt" in stored) return stored as Deleted;
      return changedSchema.safeParse(stored).data;
    } catch {
      return undefined;
    }
  }

  private write(id: string, pending: Pending) {
    const value = JSON.stringify(pending);
    try {
      this.storage.setItem(PREFIX + id, value);
      this.memory.delete(id);
    } catch {
      this.memory.set(id, value);
    }
  }
}

/** `crypto.randomUUID` only exists on secure pages, and the app can be opened from the home network. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
