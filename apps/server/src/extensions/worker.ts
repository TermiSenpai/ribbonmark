import { ExtensionFailure, type FailureCode } from "@app/extension-sdk";
import { takeMedia } from "@app/extension-sdk/page-media";
import {
  callExtension,
  type Host,
  type HostRequest,
  type HostResponse,
  type Limits,
} from "@app/extension-sdk/sandbox";

/** What the server asks of this program. */
export type Order =
  | { call: number; run: { code: string; name: string; args: unknown[]; limits: Limits } }
  | { call: number; ask: number; response: HostResponse }
  | { call: number; ask: number; failure: Failed };
/** What this program answers, or asks for in the middle. */
export type Report =
  | { call: number; result: unknown }
  | { call: number; failure: Failed }
  | { call: number; ask: number; request: HostRequest }
  | { call: number; log: string };
export type Failed = { code: FailureCode; detail: string | undefined };

type Waiting = { resolve: (response: HostResponse) => void; reject: (error: Error) => void };
const waiting = new Map<string, Waiting>();

const report = (message: Report) => process.send?.(message);

process.on("message", (message) => {
  const order = message as Order;
  if ("run" in order) return void run(order);
  const key = `${order.call}/${order.ask}`;
  const waiter = waiting.get(key);
  waiting.delete(key);
  if ("response" in order) waiter?.resolve(order.response);
  else waiter?.reject(new ExtensionFailure(order.failure.code, order.failure.detail));
});
// Without the server there is nobody to work for.
process.on("disconnect", () => process.exit());

async function run({ call, run }: Extract<Order, { run: unknown }>) {
  let asks = 0;
  const host: Host = {
    fetch: (request) =>
      new Promise((resolve, reject) => {
        const ask = ++asks;
        waiting.set(`${call}/${ask}`, { resolve, reject });
        report({ call, ask, request });
      }),
    log: (text) => report({ call, log: text }),
  };
  try {
    const result = await callExtension({ ...run, host });
    report({ call, result: run.name === "getChapter" ? withMedia(result) : result });
  } catch (error) {
    const { code, detail } =
      error instanceof ExtensionFailure ? error : new ExtensionFailure("extension.failed", String(error));
    report({ call, failure: { code, detail } });
  }
}

/** The page comes from anywhere, so it is not the server who reads it. */
function withMedia(result: unknown): unknown {
  const { html, baseUrl } = (result ?? {}) as { html?: unknown; baseUrl?: unknown };
  if (typeof html !== "string") return result;
  return takeMedia(html, typeof baseUrl === "string" ? baseUrl : undefined);
}
