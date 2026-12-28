import { ApiError, type ErrorCode, MAX_FILE_BYTES } from "@app/api-contract";
import type { UploadOptions } from "@app/api-contract/upload";

export type ChosenFile = { name: string; file: File };
export type SendState = "waiting" | "sending" | "sent" | "failed";

/** A file, or a folder with everything in it. */
export type SentRow = {
  name: string;
  files: number;
  size: number;
  state: SendState;
  /** 0..1 */
  progress: number;
  error: ErrorCode | "network" | null;
  isFolder: boolean;
};

type Item = ChosenFile & {
  state: SendState;
  progress: number;
  error: SentRow["error"];
  stop: AbortController;
};

export type FileSenderOptions = {
  send: (name: string, file: File, options: UploadOptions) => Promise<unknown>;
  /** Takes out of the import what had arrived. */
  remove: (name: string) => Promise<unknown>;
  /** Bytes of the largest file that is accepted. */
  limit?: number;
  parallel?: number;
};

const topOf = (name: string) => name.split("/")[0]!;

/** Sends the files of an import, a few at a time. It goes on when its screen is left. */
export class FileSender {
  private readonly options: Required<FileSenderOptions>;
  private items: Item[] = [];
  private readonly listeners = new Set<() => void>();
  private shown: SentRow[] | null = null;

  constructor(options: FileSenderOptions) {
    this.options = { limit: MAX_FILE_BYTES, parallel: 3, ...options };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** Folders in one row, in the order they were chosen. */
  rows = (): SentRow[] => {
    this.shown ??= [...Map.groupBy(this.items, ({ name }) => topOf(name))].map(([name, items]) =>
      rowOf(name, items),
    );
    return this.shown;
  };

  isBusy = () => this.items.some(({ state }) => state === "waiting" || state === "sending");

  add(files: readonly ChosenFile[]) {
    const names = new Set(files.map(({ name }) => name));
    for (const item of this.items) if (names.has(item.name)) item.stop.abort();
    this.items = [
      ...this.items.filter(({ name }) => !names.has(name)),
      ...files.map(({ name, file }): Item => {
        const isTooBig = file.size > this.options.limit;
        return {
          name,
          file,
          state: isTooBig ? "failed" : "waiting",
          error: isTooBig ? "file.tooLarge" : null,
          progress: 0,
          stop: new AbortController(),
        };
      }),
    ];
    this.next();
  }

  /** Tries again what failed in a file or in a folder. */
  retry(row: string) {
    for (const item of this.items) {
      if (topOf(item.name) !== row || item.state !== "failed" || item.error === "file.tooLarge") continue;
      Object.assign(item, { state: "waiting", error: null, progress: 0, stop: new AbortController() });
    }
    this.next();
  }

  async takeOut(row: string) {
    const own = this.items.filter(({ name }) => topOf(name) === row);
    this.items = this.items.filter((item) => !own.includes(item));
    for (const { stop } of own) stop.abort();
    this.next();
    if (own.every(({ state, error }) => state === "waiting" || error === "file.tooLarge")) return;
    try {
      await this.options.remove(row);
    } catch (error) {
      // It was stopped before it got there.
      if (!(error instanceof ApiError && error.code === "notFound")) throw error;
    }
  }

  private next() {
    const { parallel } = this.options;
    let sending = this.items.filter(({ state }) => state === "sending").length;
    for (const item of this.items) {
      if (sending >= parallel) break;
      if (item.state !== "waiting") continue;
      sending++;
      void this.send(item);
    }
    this.changed();
  }

  private async send(item: Item) {
    const { signal } = item.stop;
    item.state = "sending";
    try {
      await this.options.send(item.name, item.file, {
        signal,
        onProgress: (progress) => {
          item.progress = progress;
          this.changed();
        },
      });
      item.state = "sent";
      item.progress = 1;
    } catch (error) {
      item.state = "failed";
      item.error = error instanceof ApiError ? error.code : "server.unexpected";
    }
    if (!signal.aborted) this.next();
  }

  private changed() {
    this.shown = null;
    for (const listener of this.listeners) listener();
  }
}

function rowOf(name: string, items: readonly Item[]): SentRow {
  const size = items.reduce((sum, { file }) => sum + file.size, 0);
  const failed = items.find(({ state }) => state === "failed");
  const isMoving = items.some(({ state, progress }) => state === "sending" || (state === "sent" && progress));
  const sent = items.reduce((sum, { file, progress }) => sum + file.size * progress, 0);
  const isSent = items.every(({ state }) => state === "sent");
  return {
    name,
    files: items.length,
    size,
    state: isSent ? "sent" : failed ? "failed" : isMoving ? "sending" : "waiting",
    progress: isSent ? 1 : size === 0 ? 0 : sent / size,
    error: failed?.error ?? null,
    isFolder: items.some((item) => item.name.includes("/")),
  };
}
