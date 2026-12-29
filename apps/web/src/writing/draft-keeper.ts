import {
  type ApiClient,
  ApiError,
  type Draft,
  type DraftInput,
  draftInputSchema,
  type HistoryText,
} from "@app/api-contract";

const PREFIX = "draft:";
/** What a sudden end can lose: what was written since the last note on the device. */
const JOURNAL_MS = 900;
const PAUSE_MS = 1000;
const LONGEST_WAIT_MS = 5000;
const RETRY_MS = 5000;
/** What browsers let a request carry while the page closes. */
const KEEPALIVE_BYTES = 60_000;

export type Written = HistoryText;
export type DraftStatus =
  /** Without a date, everything written is published. */
  | { state: "saved"; savedAt: string | null }
  | { state: "pending" | "saving" | "offline" }
  /** It was changed somewhere else since it was opened here. */
  | { state: "conflict"; theirs: Draft }
  | { state: "failed"; code: ApiError["code"] };

type Server = Pick<ApiClient, "getDraft" | "saveDraft" | "discardDraft" | "publishChapter">;
type Journal = Written & { baseVersion: number; unconfirmed: string[] };

/**
 * Looks after the text of a chapter while it is written: a copy on the device within a second and
 * another on the server when the writing pauses. Whatever happens in between, one of the two has it.
 */
export class DraftKeeper {
  readonly chapterId: string;
  /** What to open the editor with: the text of the server, or a later one left on this device. */
  readonly initial: Written;
  private readonly storage: Storage;
  private readonly server: Server;
  private version: number;
  private read: () => Written;
  private isDirty = false;
  private keepsPrevious = false;
  /** Texts sent whose answer never came. The server may have them. */
  private unconfirmed: string[] = [];
  private status: DraftStatus;
  private queue: Promise<unknown> = Promise.resolve();
  private isStopped = false;
  private dirtySince = 0;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private journalTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly listeners = new Set<() => void>();

  constructor(storage: Storage, server: Server, draft: Draft) {
    this.storage = storage;
    this.server = server;
    this.chapterId = draft.chapterId;
    this.version = draft.version;
    this.status = { state: "saved", savedAt: draft.savedAt };
    const { title, document } = draft;
    this.initial = { title, document };

    const left = readJournal(storage, draft.chapterId);
    if (left && fingerprint(left) !== fingerprint(draft)) {
      this.initial = { title: left.title, document: left.document };
      this.isDirty = true;
      if (left.baseVersion === draft.version || left.unconfirmed.includes(fingerprint(draft))) {
        this.status = { state: "pending" };
        this.scheduleSave(PAUSE_MS);
      } else {
        this.version = left.baseVersion;
        this.status = { state: "conflict", theirs: draft };
      }
    } else if (left) this.forgetJournal();
    this.read = () => this.initial;
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly getStatus = () => this.status;
  /** There is something on its way to the server, or that will be tried again. */
  get hasPending() {
    const { status } = this;
    if (status.state === "conflict") return false;
    if (status.state === "failed" && !canRetry(status.code)) return false;
    return this.isDirty || status.state === "saving";
  }

  /** Something was written. The text is only asked for when it is time to save it. */
  change(read: () => Written) {
    this.read = read;
    if (!this.isDirty) this.dirtySince = Date.now();
    this.isDirty = true;
    this.journalTimer ??= setTimeout(() => this.writeJournal(), JOURNAL_MS);
    if (this.status.state === "conflict" || this.status.state === "offline") return;
    if (this.status.state !== "saving") this.tell({ state: "pending" });
    const longest = this.dirtySince + LONGEST_WAIT_MS - Date.now();
    this.scheduleSave(Math.max(0, Math.min(PAUSE_MS, longest)));
  }

  /** The page is no longer in view, and may never be again. */
  hide() {
    if (!this.isDirty) return;
    this.writeJournal();
    if (this.status.state === "conflict") return;
    const isSmall = JSON.stringify(this.read()).length * 2 < KEEPALIVE_BYTES;
    void this.flush({ keepalive: isSmall });
  }

  /** Saves what is not saved yet. It never fails: the state tells how it went. */
  flush(options: { keepalive?: boolean } = {}): Promise<void> {
    return this.enqueue(() => this.save(options));
  }

  dispose() {
    this.isStopped = true;
    clearTimeout(this.saveTimer);
    clearTimeout(this.journalTimer);
  }

  publish(): Promise<void> {
    return this.enqueue(async () => {
      await this.saveOrThrow();
      try {
        const { version } = await this.server.publishChapter(this.chapterId, this.version);
        this.version = version;
      } catch (error) {
        if (codeOf(error) === "draft.conflict") {
          const theirs = await this.server.getDraft(this.chapterId);
          this.isDirty = true;
          this.writeJournal();
          this.tell({ state: "conflict", theirs });
        }
        throw error;
      }
      this.settle(null);
    });
  }

  /** Goes back to the published text and gives it. */
  discard(): Promise<Written> {
    return this.enqueue(async () => {
      // So that it can be found in the history.
      await this.saveOrThrow();
      await this.server.discardDraft(this.chapterId);
      return this.adopt(await this.server.getDraft(this.chapterId));
    });
  }

  /** What comes next replaces the text: the one there is now stays in the history. */
  keepPrevious(): Promise<void> {
    return this.enqueue(async () => {
      await this.saveOrThrow();
      this.keepsPrevious = true;
    });
  }

  /** In a conflict, the other text goes to the history and this one stays. */
  keepMine(): Promise<void> {
    return this.enqueue(async () => {
      await this.replaceWithMine();
      this.settle(this.savedAt);
    });
  }

  /** In a conflict, this text goes to the history and the other one stays. */
  takeTheirs(): Promise<Written> {
    return this.enqueue(async () => {
      if (this.status.state !== "conflict") return this.read();
      const { theirs } = this.status;
      await this.replaceWithMine();
      if (theirs.savedAt) {
        const { title, document } = theirs;
        await this.server.saveDraft(this.chapterId, {
          title,
          document,
          baseVersion: this.version,
          keepPrevious: true,
        });
      } else await this.server.discardDraft(this.chapterId);
      return this.adopt(await this.server.getDraft(this.chapterId));
    });
  }

  private savedAt: string | null = null;

  private async replaceWithMine() {
    const { version, savedAt } = await this.server.saveDraft(this.chapterId, {
      ...this.read(),
      baseVersion: this.version,
      force: true,
    });
    this.version = version;
    this.savedAt = savedAt;
    this.isDirty = false;
  }

  private adopt(draft: Draft): Written {
    const { title, document, version, savedAt } = draft;
    this.version = version;
    this.isDirty = false;
    this.read = () => ({ title, document });
    this.settle(savedAt);
    return { title, document };
  }

  /** Everything written until now is on the server. */
  private settle(savedAt: string | null) {
    this.unconfirmed = [];
    if (this.isDirty) {
      this.writeJournal();
      this.tell({ state: "pending" });
      this.scheduleSave(PAUSE_MS);
      return;
    }
    this.forgetJournal();
    this.tell({ state: "saved", savedAt });
  }

  private async saveOrThrow() {
    await this.save();
    if (this.status.state === "conflict") throw new ApiError("draft.conflict");
    if (this.status.state === "offline") throw new ApiError("network");
    if (this.status.state === "failed") throw new ApiError(this.status.code);
  }

  private async save({ keepalive = false } = {}): Promise<void> {
    clearTimeout(this.saveTimer);
    if (!this.isDirty || this.status.state === "conflict") return;
    const text = this.read();
    this.isDirty = false;
    // While it is failing, trying again is not news.
    if (this.status.state === "pending") this.tell({ state: "saving" });
    const input: DraftInput = { ...text, baseVersion: this.version };
    if (this.keepsPrevious) input.keepPrevious = true;
    try {
      const { version, savedAt } = await this.server.saveDraft(this.chapterId, input, { keepalive });
      this.version = version;
      this.keepsPrevious = false;
      this.settle(savedAt);
    } catch (error) {
      this.isDirty = true;
      await this.recover(error, text);
    }
  }

  private async recover(error: unknown, text: Written): Promise<void> {
    const code = codeOf(error);
    if (code === "draft.conflict") {
      let theirs: Draft;
      try {
        theirs = await this.server.getDraft(this.chapterId);
      } catch (other) {
        return this.recover(other, text);
      }
      if ([...this.unconfirmed, fingerprint(text)].includes(fingerprint(theirs))) {
        // It was this very text, or one before it, whose answer was lost.
        this.version = theirs.version;
        this.unconfirmed = [];
        return this.save();
      }
      this.writeJournal();
      return this.tell({ state: "conflict", theirs });
    }
    if (code === "network") {
      this.unconfirmed.push(fingerprint(text));
      this.tell({ state: "offline" });
    } else this.tell({ state: "failed", code });
    this.writeJournal();
    if (canRetry(code)) this.scheduleSave(RETRY_MS);
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const done = this.queue.then(work);
    this.queue = done.catch(() => {});
    return done;
  }

  private scheduleSave(delay: number) {
    clearTimeout(this.saveTimer);
    if (!this.isStopped) this.saveTimer = setTimeout(() => void this.flush(), delay);
  }

  private writeJournal() {
    clearTimeout(this.journalTimer);
    this.journalTimer = undefined;
    if (!this.isDirty) return;
    const journal: Journal = {
      ...this.read(),
      baseVersion: this.version,
      unconfirmed: this.unconfirmed,
    };
    try {
      this.storage.setItem(PREFIX + this.chapterId, JSON.stringify(journal));
    } catch {
      // The storage is full or blocked: the server still gets the text.
    }
  }

  private forgetJournal() {
    clearTimeout(this.journalTimer);
    this.journalTimer = undefined;
    this.storage.removeItem(PREFIX + this.chapterId);
  }

  private tell(status: DraftStatus) {
    if (status.state === this.status.state && status.state !== "saved" && status.state !== "failed") return;
    this.status = status;
    for (const listener of this.listeners) listener();
  }
}

/** Whoever writes is asked to come in again without leaving the page. */
const canRetry = (code: ApiError["code"]) =>
  code === "network" || code === "server.unexpected" || code === "account.required";

const codeOf = (error: unknown): ApiError["code"] =>
  error instanceof ApiError ? error.code : "server.unexpected";

function readJournal(storage: Storage, chapterId: string): Journal | null {
  try {
    const left = JSON.parse(storage.getItem(PREFIX + chapterId) ?? "null");
    const parsed = draftInputSchema.safeParse(left);
    if (!parsed.success) return null;
    const { title, document, baseVersion } = parsed.data;
    return {
      title,
      document,
      baseVersion,
      unconfirmed: Array.isArray(left.unconfirmed) ? left.unconfirmed : [],
    };
  } catch {
    return null;
  }
}

/** The same for two texts that say the same, whatever the order of their properties. */
function fingerprint({ title, document }: Written): string {
  const text = JSON.stringify([title?.trim() || null, document], (_, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([one], [other]) => (one < other ? -1 : 1)))
      : value,
  );
  // cyrb53: short enough to keep several next to the text.
  let one = 0xdeadbeef;
  let two = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    one = Math.imul(one ^ code, 2654435761);
    two = Math.imul(two ^ code, 1597334677);
  }
  one = Math.imul(one ^ (one >>> 16), 2246822507) ^ Math.imul(two ^ (two >>> 13), 3266489909);
  two = Math.imul(two ^ (two >>> 16), 2246822507) ^ Math.imul(one ^ (one >>> 13), 3266489909);
  return `${text.length}:${(4294967296 * (2097151 & two) + (one >>> 0)).toString(36)}`;
}
