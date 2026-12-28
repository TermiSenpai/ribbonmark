import { type ChildProcess, fork } from "node:child_process";
import { type ImportErrorCode, ImportRefusal } from "@app/importers";
import type { Notice, Reply, Results, Task } from "./worker.ts";

export type ReaderLimits = {
  /** Longest time for one file, or without knowing anything of the ones that tell how they go. */
  readMs: number;
  memoryMb: number;
};

export type ReaderOptions = {
  /** The program that reads. In a finished build it is another file. */
  workerFile: URL | string;
  limits: ReaderLimits;
};

const IDLE_MS = 10_000;
/** What is kept of its complaints, to know why it could not even start. */
const COMPLAINT = 2000;

/**
 * Reads in another process, one task at a time. A file made to do harm, or just too big, takes that process
 * down with it and not the server. A thread is not enough: when it runs out of memory, everything can fall.
 */
export class ImportReader {
  private readonly options: ReaderOptions;
  private worker: ChildProcess | undefined;
  private complaint = "";
  private idle: NodeJS.Timeout | undefined;
  private last: Promise<unknown> = Promise.resolve();

  constructor(options: ReaderOptions) {
    this.options = options;
  }

  run<T extends Task>(task: T, onProgress?: (part: number) => void): Promise<Results[T["type"]]> {
    const result = this.last.then(() => this.start(task, onProgress));
    this.last = result.catch(() => {});
    return result as Promise<Results[T["type"]]>;
  }

  /** What was being read ends with an error. */
  async stop() {
    clearTimeout(this.idle);
    const { worker } = this;
    this.worker = undefined;
    if (!worker || worker.exitCode !== null || worker.signalCode !== null) return;
    const gone = new Promise((resolve) => worker.once("exit", resolve));
    worker.kill("SIGKILL");
    await gone;
  }

  private launch(): ChildProcess {
    const { workerFile, limits } = this.options;
    const worker = fork(workerFile, {
      execArgv: [`--max-old-space-size=${limits.memoryMb}`],
      serialization: "advanced",
      stdio: ["ignore", "ignore", "pipe", "ipc"],
      windowsHide: true,
    });
    this.complaint = "";
    worker.stderr?.setEncoding("utf8").on("data", (text: string) => {
      this.complaint = (this.complaint + text).slice(-COMPLAINT);
    });
    // It is told to whoever is waiting, and otherwise there is nobody to tell.
    worker.on("error", () => {});
    return worker;
  }

  private start(task: Task, onProgress?: (part: number) => void): Promise<Results[Task["type"]]> {
    clearTimeout(this.idle);
    this.worker ??= this.launch();
    const { worker } = this;
    return new Promise((resolve, reject) => {
      const finish = (settle: () => void) => {
        clearTimeout(timer);
        // One by one: it is used again for the next task.
        worker.off("message", onMessage).off("error", onError).off("exit", onExit);
        settle();
      };
      const forget = () => {
        if (this.worker === worker) this.worker = undefined;
      };
      const giveUp = (code: ImportErrorCode) => {
        forget();
        finish(() => reject(new ImportRefusal(code)));
        worker.kill("SIGKILL");
      };
      const onMessage = (message: unknown) => {
        const answer = message as Reply | Notice;
        if ("progress" in answer) {
          timer.refresh();
          onProgress?.(answer.progress);
          return;
        }
        finish(() => {
          this.idle = setTimeout(() => void this.stop(), IDLE_MS);
          this.idle.unref();
          if ("result" in answer) resolve(answer.result);
          else if ("refused" in answer) reject(new ImportRefusal(answer.refused));
          else reject(new Error(answer.failed));
        });
      };
      const onError = (error: Error) => {
        forget();
        finish(() => reject(error));
      };
      const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
        const wasStopped = this.worker !== worker;
        forget();
        const ranOut = !wasStopped && (code === ABORTED || signal === "SIGABRT" || signal === "SIGKILL");
        const why = wasStopped
          ? "The reading was stopped."
          : `The reading ended by itself. ${this.complaint}`;
        finish(() => reject(ranOut ? new ImportRefusal("import.tooLarge") : new Error(why)));
      };
      const timer = setTimeout(() => giveUp("import.tooLarge"), this.options.limits.readMs);
      worker.on("message", onMessage).on("error", onError).on("exit", onExit);
      worker.send(task);
    });
  }
}

/** How Node ends when it runs out of memory, on Windows. On Linux it is a signal, its own or the system's. */
const ABORTED = 134;
