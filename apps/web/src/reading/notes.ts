import { type Annotation, type ApiClient, annotationSchema } from "@app/api-contract";

const PREFIX = "note:";
/** What the server does not have yet: the note as it is now, or null if it was deleted. */
type Pending = Annotation | null;
type Api = Pick<ApiClient, "saveAnnotation" | "deleteAnnotation">;

/** Changes wait on the device until the server has them, so a note is never lost with the connection. */
export class NoteStore {
  private readonly storage: Storage;
  private readonly api: Api;
  /** For when the storage of the browser is full or blocked. */
  private readonly memory = new Map<string, string>();

  constructor(storage: Storage, api: Api) {
    this.storage = storage;
    this.api = api;
  }

  /** What the server knows, with the changes it does not have yet. */
  merge(fromServer: readonly Annotation[]): Annotation[] {
    const pending = new Map(this.pendingIds().map((id) => [id, this.read(id)]));
    const known = fromServer.map((annotation) => {
      const change = pending.get(annotation.id);
      pending.delete(annotation.id);
      return change === undefined ? annotation : change;
    });
    return [...known, ...pending.values()].filter((annotation) => annotation != null);
  }

  /** Tells whether the server has it. */
  save(annotation: Annotation, options?: { keepalive?: boolean }): Promise<boolean> {
    this.write(annotation.id, annotation);
    return this.send(annotation.id, options);
  }

  remove(id: string): Promise<boolean> {
    this.write(id, null);
    return this.send(id);
  }

  async sendPending(): Promise<void> {
    await Promise.all(this.pendingIds().map((id) => this.send(id)));
  }

  private async send(id: string, options?: { keepalive?: boolean }): Promise<boolean> {
    const pending = this.read(id);
    if (pending === undefined) return true;
    const sent = this.raw(id);
    try {
      if (pending === null) await this.api.deleteAnnotation(id);
      else {
        const { chapterId, kind, color, note, anchor, createdAt, updatedAt } = pending;
        const input = { chapterId, kind, color, note, anchor, createdAt, updatedAt };
        await this.api.saveAnnotation(id, input, options);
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
      return annotationSchema.nullable().safeParse(JSON.parse(this.raw(id) ?? "")).data;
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
