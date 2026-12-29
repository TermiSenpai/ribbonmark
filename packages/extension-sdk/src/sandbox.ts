import variant from "@jitl/quickjs-ng-wasmfile-release-sync";
import {
  newQuickJSWASMModuleFromVariant,
  type QuickJSContext,
  type QuickJSHandle,
  type QuickJSSyncVariant,
} from "quickjs-emscripten-core";
import { ExtensionFailure, isFailureCode } from "./failure.ts";
import { type Description, readDescription } from "./manifest.ts";
import { prelude } from "./prelude.ts";
import { treeOf } from "./tree.ts";

export type HostRequest = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
  auth?: { user: string; password: string };
};
export type HostResponse = { status: number; url: string; headers: Record<string, string>; body: string };
/** All that an extension can ask of the one that runs it. */
export type Host = {
  fetch: (request: HostRequest) => Promise<HostResponse>;
  log?: (text: string) => void;
};

export type Limits = {
  /** Working, without what it waits for a page. */
  cpuMs: number;
  totalMs: number;
  memoryBytes: number;
};
export const usualLimits: Limits = { cpuMs: 5000, totalMs: 60_000, memoryBytes: 64 * 1024 ** 2 };
/** With more, the stack that ends first is the one of the program that runs it. */
const MAX_STACK = 128 * 1024;
const MAX_ANSWER = 8 * 1024 ** 2;
const MAX_REQUESTS = 100;
const MAX_LINES = 50;

type Call = {
  code: string;
  name: string;
  args: readonly unknown[];
  host: Host;
  limits?: Limits;
};

/**
 * Runs one function of an extension. Everything it had is thrown away at the end.
 *
 * A few operations of the interpreter cannot be stopped from here, like filling a text without memory for
 * it. So this only runs in a process of its own, and whoever starts it ends it when it takes too long.
 */
export async function callExtension({
  code,
  name,
  args,
  host,
  limits = usualLimits,
}: Call): Promise<unknown> {
  // With a memory of its own every time: nothing is left of the call before, whatever it did.
  const quickjs = await newQuickJSWASMModuleFromVariant(variant as unknown as QuickJSSyncVariant);
  const runtime = quickjs.newRuntime();
  runtime.setMemoryLimit(limits.memoryBytes);
  runtime.setMaxStackSize(MAX_STACK);
  const vm = runtime.newContext();
  const ends = Date.now() + limits.totalMs;
  let worked = 0;
  let entered = 0;
  const isLate = () => worked + (performance.now() - entered) > limits.cpuMs || Date.now() > ends;
  let wasStopped = false;
  runtime.setInterruptHandler(() => {
    wasStopped ||= isLate();
    return wasStopped;
  });

  let refused: ExtensionFailure | undefined;
  /** What it threw, told by what stopped it. */
  const failureOf = (error: QuickJSHandle): ExtensionFailure => {
    if (wasStopped) return new ExtensionFailure("extension.tooSlow");
    const what = describe(vm, error);
    if (/out of memory|Array buffer allocation failed|invalid array buffer length/i.test(what)) {
      return new ExtensionFailure("extension.noMemory");
    }
    return refused ?? new ExtensionFailure("extension.failed", what);
  };
  /** Everything that runs its code goes through here. */
  const enter = <Result>(run: () => Result): Result => {
    entered = performance.now();
    let given: { result: Result } | { error: unknown };
    try {
      given = { result: run() };
    } catch (error) {
      given = { error };
    }
    worked += performance.now() - entered;
    if (wasStopped) throw new ExtensionFailure("extension.tooSlow");
    if ("result" in given) return given.result;
    // Not an error of the extension: the program that runs it gave up, which only happens without memory.
    throw given.error instanceof ExtensionFailure ? given.error : new ExtensionFailure("extension.noMemory");
  };
  const evaluate = (source: string, file: string, type: "global" | "module") =>
    enter(() => {
      const result = vm.evalCode(source, file, { type });
      if (result.error) throw failureOf(result.error);
      return result.value;
    });
  const work = () =>
    enter(() => {
      const result = runtime.executePendingJobs();
      if (result.error) throw failureOf(result.error);
    });

  const waiting = new Set<Promise<void>>();
  let requests = 0;
  let lines = 0;
  const give = (name: string, run: (...given: string[]) => QuickJSHandle) => {
    const handle = vm.newFunction(name, (...given) => run(...given.map((value) => vm.getString(value))));
    vm.setProp(vm.global, name, handle);
  };
  give("__ask", (request = "") => {
    const answer = vm.newPromise();
    const isOver = ++requests > MAX_REQUESTS;
    const asked = isOver
      ? Promise.reject(new ExtensionFailure("extension.tooMany"))
      : host.fetch(JSON.parse(request) as HostRequest);
    const done: Promise<void> = asked
      .then(
        (response) => {
          refused = failureOfStatus(response.status);
          answer.resolve(vm.newString(JSON.stringify(response)));
        },
        (error: unknown) => {
          const { code, detail } = error as Partial<ExtensionFailure>;
          refused = new ExtensionFailure(isFailureCode(code) ? code : "extension.unreachable", detail);
          answer.reject(vm.newError(refused.message));
        },
      )
      .finally(() => waiting.delete(done));
    waiting.add(done);
    return answer.handle;
  });
  give("__parse", (source = "", isXml = "") =>
    vm.newString(JSON.stringify(treeOf(source, isXml === "true"))),
  );
  give("__resolve", (address = "", base = "") =>
    vm.newString(URL.parse(address, base || undefined)?.href ?? ""),
  );
  give("__log", (text = "") => {
    if (++lines <= MAX_LINES) host.log?.(text.slice(0, 500));
    return vm.undefined;
  });

  /** Until it gives something, or nothing that it waits for can arrive. */
  const settle = async (promise: QuickJSHandle): Promise<QuickJSHandle> => {
    for (;;) {
      work();
      const state = vm.getPromiseState(promise);
      if (state.type === "fulfilled") return state.value;
      if (state.type === "rejected") throw failureOf(state.error);
      if (waiting.size === 0) throw new ExtensionFailure("extension.failed", "It waits for nothing");
      let timer: NodeJS.Timeout | undefined;
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new ExtensionFailure("extension.tooSlow")),
          Math.max(0, ends - Date.now()),
        );
      });
      await Promise.race([late, ...waiting]).finally(() => clearTimeout(timer));
    }
  };

  const start = evaluate(prelude, "app.js", "global");
  const exported = await settle(evaluate(code, "extension.js", "module"));
  const promise = enter(() => {
    const given = [exported, vm.newString(name), vm.newString(JSON.stringify(args))];
    const result = vm.callFunction(start, vm.undefined, ...given);
    if (result.error) throw failureOf(result.error);
    return result.value;
  });
  const answer = await settle(promise);
  if (vm.typeof(answer) !== "string") throw new ExtensionFailure("extension.failed", `It has no ${name}`);
  if (vm.getNumber(vm.getProp(answer, "length")) > MAX_ANSWER)
    throw new ExtensionFailure("extension.noMemory");
  return JSON.parse(vm.getString(answer));
}

/** What an extension says of itself. */
export async function describeExtension(code: string, limits?: Limits): Promise<Description> {
  const host: Host = { fetch: () => Promise.reject(new ExtensionFailure("extension.notAllowed")) };
  const call = { code, name: "manifest", args: [], host, ...(limits && { limits }) };
  const found = await callExtension(call).catch((error: ExtensionFailure) => {
    throw new ExtensionFailure("extension.invalid", error.detail ?? error.code);
  });
  return readDescription(found);
}

/** What an answer says, in case the extension has no other explanation. */
function failureOfStatus(status: number): ExtensionFailure | undefined {
  if (status < 400) return undefined;
  const isClosed = status === 401 || status === 403;
  return new ExtensionFailure(isClosed ? "extension.noAccess" : "extension.unreachable", `HTTP ${status}`);
}

function describe(vm: QuickJSContext, error: QuickJSHandle): string {
  try {
    const value = vm.dump(error) as { name?: unknown; message?: unknown } | string;
    if (typeof value === "string") return value;
    return `${value.name ?? "Error"}: ${value.message ?? ""}`;
  } catch {
    return "out of memory";
  }
}
