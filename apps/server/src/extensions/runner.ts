import { type ChildProcess, fork } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type Asked,
  type Description,
  ExtensionFailure,
  type FunctionName,
  functions,
  type Given,
  readDescription,
} from "@app/extension-sdk";
import type { HostRequest, HostResponse, Limits } from "@app/extension-sdk/sandbox";
import type { Order, Report } from "./worker.ts";

export type RunnerOptions = {
  /** The program that runs them. In a finished build it is another file. */
  workerFile?: URL | string | undefined;
  limits?: Partial<Limits> | undefined;
  onLog?: ((extension: string, text: string) => void) | undefined;
};
type Fetch = (request: HostRequest, signal: AbortSignal) => Promise<HostResponse>;

const usual: Limits = { cpuMs: 5000, totalMs: 60_000, memoryBytes: 64 * 1024 ** 2 };
const IDLE_MS = 10_000;
/** What it gets, over its time, to say by itself that it took too long. */
const GRACE_MS = 1000;
/** Of the program. Each call has its own memory, with its own limit. */
const PROGRAM_MB = 256;

type Pending = {
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
  fetch: Fetch;
  stop: AbortController;
  timer: NodeJS.Timeout;
};
type Program = { process: ChildProcess; pending: Map<number, Pending>; idle?: NodeJS.Timeout | undefined };

/**
 * Runs each extension inside a program of its own, which can only read itself: neither the data, nor other
 * programs, nor what this one knows of the computer. It asks here for every page that it wants.
 *
 * Inside it, the code of the extension is not even code of that program: an interpreter reads it. Ending the
 * program is what stops the few things that the interpreter cannot stop by itself.
 */
export class ExtensionRunner {
  private readonly workerFile: string;
  private readonly limits: Limits;
  private readonly onLog: RunnerOptions["onLog"];
  private readonly programs = new Map<string, Program>();
  private calls = 0;

  constructor({ workerFile = new URL("./worker.ts", import.meta.url), limits, onLog }: RunnerOptions = {}) {
    this.workerFile = typeof workerFile === "string" ? workerFile : fileURLToPath(workerFile);
    this.limits = { ...usual, ...limits };
    this.onLog = onLog;
  }

  async close() {
    await Promise.all([...this.programs.keys()].map((id) => this.stop(id)));
  }

  /** What was being done with it ends with an error. */
  async stop(id: string) {
    const program = this.programs.get(id);
    if (!program) return;
    const { process } = program;
    const isGone = process.exitCode !== null || process.signalCode !== null;
    const gone = isGone || new Promise((resolve) => process.once("exit", resolve));
    this.end(id, program, new ExtensionFailure("extension.failed", "Stopped"));
    await gone;
  }

  /** What it says of itself. It cannot ask for anything yet. */
  async describe(code: string): Promise<Description> {
    // Nobody knows yet whose it is.
    const id = `new/${++this.calls}`;
    const fetch = () => Promise.reject(new ExtensionFailure("extension.notAllowed"));
    try {
      return readDescription(
        await this.run(id, { code, name: "manifest", args: [], fetch }).catch((error: ExtensionFailure) => {
          throw new ExtensionFailure("extension.invalid", error.detail ?? error.code);
        }),
      );
    } finally {
      await this.stop(id);
    }
  }

  /** Calls one of its functions, and makes sure that what it gives is what was asked for. */
  async call<Name extends FunctionName>(
    extension: { id: string; code: string },
    name: Name,
    asked: Asked[Name],
    { settings, fetch }: { settings: object; fetch: Fetch },
  ): Promise<Given[Name]> {
    const { id, code } = extension;
    const found = await this.run(id, { code, name, args: [asked, settings], fetch });
    const { data, error } = functions[name].safeParse(found);
    if (!error) return data as Given[Name];
    const [issue] = error.issues;
    throw new ExtensionFailure("extension.failed", `${name}: ${issue?.path.join(".")}: ${issue?.message}`);
  }

  private run(
    id: string,
    { fetch, ...given }: { code: string; name: string; args: unknown[]; fetch: Fetch },
  ): Promise<unknown> {
    const program = this.programs.get(id) ?? this.start(id);
    clearTimeout(program.idle);
    const call = ++this.calls;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => this.end(id, program, new ExtensionFailure("extension.tooSlow")),
        this.limits.totalMs + GRACE_MS,
      );
      program.pending.set(call, { resolve, reject, fetch, timer, stop: new AbortController() });
      this.send(program, { call, run: { ...given, limits: this.limits } });
    });
  }

  private start(id: string): Program {
    const child = fork(this.workerFile, {
      execArgv: [
        "--permission",
        ...readable(this.workerFile).map((path) => `--allow-fs-read=${path}`),
        `--max-old-space-size=${PROGRAM_MB}`,
        "--no-warnings",
      ],
      env: {},
      stdio: ["ignore", "ignore", "pipe", "ipc"],
      windowsHide: true,
    });
    const program: Program = { process: child, pending: new Map() };
    this.programs.set(id, program);
    let complaint = "";
    child.stderr?.setEncoding("utf8").on("data", (text: string) => {
      complaint = (complaint + text).slice(-500);
    });
    child.on("message", (message) => this.receive(id, program, message as Report));
    child.on("error", (error) =>
      this.end(id, program, new ExtensionFailure("extension.failed", error.message)),
    );
    child.on("exit", () => this.end(id, program, new ExtensionFailure("extension.noMemory", complaint)));
    return program;
  }

  private receive(id: string, program: Program, report: Report) {
    const { call } = report;
    const pending = program.pending.get(call);
    if (!pending) return;
    if ("log" in report) return this.onLog?.(id, report.log);
    if ("request" in report) {
      const { ask } = report;
      pending.fetch(report.request, pending.stop.signal).then(
        (response) => this.send(program, { call, ask, response }),
        (error: Error) => {
          const { code, detail } =
            error instanceof ExtensionFailure
              ? error
              : new ExtensionFailure("extension.unreachable", error.message);
          this.send(program, { call, ask, failure: { code, detail } });
        },
      );
      return;
    }
    this.settle(program, call, () => {
      if ("result" in report) pending.resolve(report.result);
      else pending.reject(new ExtensionFailure(report.failure.code, report.failure.detail));
    });
    if (program.pending.size > 0) return;
    program.idle = setTimeout(() => void this.stop(id), IDLE_MS);
    program.idle.unref();
  }

  private send({ process }: Program, order: Order) {
    // It may have ended in the meantime, and whoever waits already knows.
    if (process.connected) process.send(order, () => {});
  }

  private settle(program: Program, call: number, finish: () => void) {
    const pending = program.pending.get(call);
    program.pending.delete(call);
    clearTimeout(pending?.timer);
    // Nobody waits any more for the pages that it asked for.
    pending?.stop.abort();
    finish();
  }

  private end(id: string, program: Program, error: ExtensionFailure) {
    clearTimeout(program.idle);
    if (this.programs.get(id) === program) this.programs.delete(id);
    for (const [call, { reject }] of program.pending) this.settle(program, call, () => reject(error));
    program.process.kill("SIGKILL");
  }
}

/** The files of the program and of what it uses. */
function readable(workerFile: string): string[] {
  const own = dirname(workerFile);
  const found = [join(own, "*")];
  const isSource = workerFile.endsWith(".ts");
  for (let folder = own; folder !== dirname(folder); folder = dirname(folder)) {
    for (const name of ["node_modules", ...(isSource ? ["packages"] : [])]) {
      if (existsSync(join(folder, name))) found.push(join(folder, name, "*"));
    }
    if (existsSync(join(folder, "package.json"))) found.push(join(folder, "package.json"));
  }
  return found;
}
