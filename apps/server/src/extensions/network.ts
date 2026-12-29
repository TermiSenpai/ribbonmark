import { lookup as findAddresses } from "node:dns/promises";
import { createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import { Agent as HttpAgent, type IncomingMessage, request as openHttp } from "node:http";
import { Agent as HttpsAgent, request as openHttps } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { ExtensionFailure } from "@app/extension-sdk";
import type { HostRequest, HostResponse } from "@app/extension-sdk/sandbox";

/** Where an extension can go: what it declared, and the addresses that whoever administers wrote for it. */
export type Allowed = { hosts: readonly string[]; addresses: readonly string[] };

export type NetworkOptions = {
  /** Every request says it, so that nobody has to guess who is asking. */
  appName: string;
  /** Without an answer in this time, there is nobody. */
  waitMs?: number;
  maxTextBytes?: number;
  /** Takes the place of the names of the network, to test. */
  lookup?: (host: string) => Promise<string[]>;
};

export type Download = { url: string; path: string; maxBytes: number };
export type Downloaded = { size: number; mime: string | null; url: string };

const MAX_REDIRECTS = 5;
/** Of a server that everybody uses: so many at the beginning, and then these every second. */
const BURST = 40;
const PER_SECOND = 5;
const METHODS = new Set(["GET", "HEAD", "POST", "PROPFIND"]);
/** What the server decides, and what is only sent to pass for another program. */
const OWN_HEADERS =
  /^(?:host|cookie|user-agent|referer|origin|connection|keep-alive|content-length|transfer-encoding|accept-encoding|te|trailer|upgrade|expect|via|forwarded|proxy-.*|x-forwarded.*|x-real-ip|sec-.*)$/;
const NAME = /^[!#$%&'*+.^_`|~0-9a-z-]+$/;

const special = new BlockList();
for (const [address, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  special.addSubnet(address, bits, "ipv4");
}
// Those that carry another address inside, and those of the examples.
for (const [address, bits] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const) {
  special.addSubnet(address, bits, "ipv6");
}
const everybody = new BlockList();
everybody.addSubnet("2000::", 3, "ipv6");

/** Of the internet: neither of this computer, nor of the house, nor of the network of whoever hosts it. */
export function isPublicAddress(address: string): boolean {
  const kind = isIP(address);
  if (kind === 4) return !special.check(address, "ipv4");
  return kind === 6 && everybody.check(address, "ipv6") && !special.check(address, "ipv6");
}

const refuse = (detail: string) => new ExtensionFailure("extension.notAllowed", detail);
const unreachable = (detail: string) => new ExtensionFailure("extension.unreachable", detail);

/**
 * The only way out of the extensions. It decides where each one can go, looking at the address where it really
 * ends: a name can point inside the house, and a page can send it to another one.
 */
export class ExtensionNetwork {
  private readonly appName: string;
  private readonly waitMs: number;
  private readonly maxTextBytes: number;
  private readonly find: (host: string) => Promise<string[]>;
  private readonly paces = new Map<string, { left: number; at: number }>();
  /** Apart, because a connection that is open is used again without looking at its address. */
  private readonly ways = {
    open: { http: new HttpAgent({ keepAlive: true }), https: new HttpsAgent({ keepAlive: true }) },
    given: { http: new HttpAgent({ keepAlive: true }), https: new HttpsAgent({ keepAlive: true }) },
  };

  constructor({ appName, waitMs = 20_000, maxTextBytes = 8 * 1024 ** 2, lookup }: NetworkOptions) {
    this.appName = appName;
    this.waitMs = waitMs;
    this.maxTextBytes = maxTextBytes;
    this.find =
      lookup ?? (async (host) => (await findAddresses(host, { all: true })).map(({ address }) => address));
  }

  close() {
    for (const { http, https } of Object.values(this.ways)) {
      http.destroy();
      https.destroy();
    }
  }

  /** A text: a page, a list, an answer. */
  async request(request: HostRequest, allowed: Allowed, signal?: AbortSignal): Promise<HostResponse> {
    const { response, url } = await this.open(request, allowed, signal);
    const parts: Buffer[] = [];
    for await (const part of this.read(response, this.maxTextBytes)) parts.push(part);
    const { "set-cookie": _, ...headers } = response.headers;
    return {
      status: response.statusCode ?? 0,
      url,
      headers: Object.fromEntries(Object.entries(headers).map(([name, value]) => [name, String(value)])),
      body: decode(Buffer.concat(parts), response.headers["content-type"] ?? ""),
    };
  }

  /** A file, straight to the disk. */
  async download(
    { url, path, maxBytes, ...rest }: Download & { auth?: HostRequest["auth"] },
    allowed: Allowed,
    signal?: AbortSignal,
  ): Promise<Downloaded> {
    const request = { url, method: "GET", headers: {}, ...(rest.auth && { auth: rest.auth }) };
    const { response, url: end } = await this.open(request, allowed, signal);
    const { statusCode: status = 0 } = response;
    if (status !== 200) {
      response.destroy();
      throw new ExtensionFailure(
        status === 401 || status === 403 ? "extension.noAccess" : "extension.unreachable",
        `HTTP ${status}`,
      );
    }
    let size = 0;
    const count = async function* (parts: AsyncIterable<Buffer>) {
      for await (const part of parts) {
        size += part.length;
        yield part;
      }
    };
    try {
      await pipeline(count(this.read(response, maxBytes)), createWriteStream(path));
    } catch (error) {
      await rm(path, { force: true });
      throw error instanceof ExtensionFailure ? error : unreachable(messageOf(error));
    }
    const [mime = ""] = (response.headers["content-type"] ?? "").split(";");
    return { size, mime: mime.trim().toLowerCase() || null, url: end };
  }

  private async open(request: HostRequest, allowed: Allowed, signal?: AbortSignal) {
    if (!METHODS.has(request.method)) throw refuse(request.method);
    let { url, method, body, auth } = request;
    let headers = Object.fromEntries(
      Object.entries(request.headers).filter(
        ([name, value]) => NAME.test(name) && !OWN_HEADERS.test(name) && !/[\r\n\0]/.test(value),
      ),
    );
    for (let count = 0; count <= MAX_REDIRECTS; count++) {
      const { target, isGiven } = place(url, allowed);
      if (!isGiven) await this.pace(target.host, signal);
      const response = await this.send({ target, isGiven, method, headers, body, auth, signal });
      const { statusCode = 0 } = response;
      const next = [301, 302, 303, 307, 308].includes(statusCode) && response.headers.location;
      if (!next) return { response, url: target.href };
      response.destroy();
      const to = URL.parse(next, target.href);
      if (!to) throw unreachable("Location");
      if (to.origin !== target.origin) {
        // What was meant for one does not go to another.
        auth = undefined;
        headers = Object.fromEntries(
          Object.entries(headers).filter(([name]) =>
            /^(?:accept|accept-language|content-type|depth)$/.test(name),
          ),
        );
      }
      if (statusCode < 307 && method === "POST") {
        method = "GET";
        body = undefined;
      }
      url = to.href;
    }
    throw unreachable("Location");
  }

  private send({ target, isGiven, method, headers, body, auth, signal }: Sending): Promise<IncomingMessage> {
    const isSecure = target.protocol === "https:";
    const agents = isGiven ? this.ways.given : this.ways.open;
    return new Promise((resolve, reject) => {
      const fail = (error: Error) =>
        reject(error instanceof ExtensionFailure ? error : unreachable(messageOf(error)));
      const sent = (isSecure ? openHttps : openHttp)(target, {
        method,
        agent: isSecure ? agents.https : agents.http,
        headers: {
          accept: "*/*",
          ...headers,
          ...(auth && {
            authorization: `Basic ${Buffer.from(`${auth.user}:${auth.password}`).toString("base64")}`,
          }),
          ...(body !== undefined && { "content-length": Buffer.byteLength(body) }),
          "accept-encoding": "gzip, br, deflate",
          "user-agent": `${this.appName} (self-hosted reader)`,
        },
        timeout: this.waitMs,
        lookup: this.lookupFor(isGiven),
        ...(signal && { signal }),
      });
      sent.on("timeout", () => sent.destroy(unreachable("Timeout")));
      sent.on("error", fail);
      sent.on("response", resolve);
      sent.end(body);
    });
  }

  /** Finds the address and looks at it at the same time, so that it cannot change in between. */
  private lookupFor(isGiven: boolean): LookupFunction {
    return (host, options, done) => {
      this.find(host).then(
        (found) => {
          const isWrong = found.length === 0 || (!isGiven && !found.every(isPublicAddress));
          if (isWrong) return done(refuse(host), "");
          const all = found.map((address) => ({ address, family: isIP(address) }));
          if (options.all) done(null, all);
          else done(null, all[0]!.address, all[0]!.family);
        },
        (error: Error) => done(error, ""),
      );
    };
  }

  /** What arrives, decompressed, while there is not too much and it goes on arriving. */
  private async *read(response: IncomingMessage, maxBytes: number): AsyncGenerator<Buffer> {
    let size = 0;
    let isTooMuch = false;
    const late = setTimeout(() => response.destroy(unreachable("Timeout")), this.waitMs);
    try {
      for await (const part of decompress(response)) {
        late.refresh();
        size += part.length;
        isTooMuch = size > maxBytes;
        if (isTooMuch) break;
        yield part;
      }
    } catch (error) {
      throw error instanceof ExtensionFailure ? error : unreachable(messageOf(error));
    } finally {
      clearTimeout(late);
      if (!response.readableEnded || isTooMuch) response.destroy();
    }
    if (isTooMuch) throw new ExtensionFailure("extension.tooMany", `> ${maxBytes} bytes`);
  }

  /** A library brought whole is thousands of requests: they wait for their turn. */
  private async pace(host: string, signal?: AbortSignal) {
    const now = Date.now();
    const pace = this.paces.get(host) ?? { left: BURST, at: now };
    const left = Math.min(BURST, pace.left + ((now - pace.at) / 1000) * PER_SECOND) - 1;
    this.paces.set(host, { left, at: now });
    if (left >= 0) return;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, (-left / PER_SECOND) * 1000);
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(unreachable("Stopped"));
      });
    });
  }
}

type Sending = {
  target: URL;
  isGiven: boolean;
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
  auth: HostRequest["auth"];
  signal: AbortSignal | undefined;
};

/** Whether it can go there. Only to an address given by hand it goes without looking at whose it is. */
function place(address: string, { hosts, addresses }: Allowed): { target: URL; isGiven: boolean } {
  const target = URL.parse(address);
  if (!target || target.username || target.password || !/^https?:$/.test(target.protocol)) {
    throw refuse(target?.host || address);
  }
  const given = addresses.flatMap((own) => URL.parse(own) ?? []);
  if (given.some(({ origin }) => origin === target.origin)) return { target, isGiven: true };
  const isUsual =
    target.protocol === "https:" && target.port === "" && isIP(target.hostname.replace(/[[\]]/g, "")) === 0;
  const isKnown =
    // The secure door of the same place, where many send whoever comes by the other one.
    given.some(({ hostname }) => hostname === target.hostname) ||
    hosts.some((host) =>
      host.startsWith("*.") ? target.hostname.endsWith(host.slice(1)) : target.hostname === host,
    );
  if (!isUsual || !isKnown) throw refuse(target.host);
  return { target, isGiven: false };
}

function decompress(response: IncomingMessage): Readable {
  const make = {
    gzip: createGunzip,
    "x-gzip": createGunzip,
    br: createBrotliDecompress,
    deflate: createInflate,
  }[response.headers["content-encoding"]?.toLowerCase() ?? ""];
  if (!make) return response;
  const open = make();
  response.on("error", (error) => open.destroy(error));
  open.on("close", () => response.destroy());
  return response.pipe(open);
}

/** By what the answer says, or by what the page says of itself. */
function decode(bytes: Buffer, type: string): string {
  const start = bytes.subarray(0, 1024).toString("latin1");
  const name =
    /charset=["']?([\w-]+)/i.exec(type)?.[1] ??
    /^\s*<\?xml[^>]*encoding=["']([\w-]+)/i.exec(start)?.[1] ??
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(start)?.[1];
  try {
    return new TextDecoder(name ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

const messageOf = (error: unknown) =>
  (error as NodeJS.ErrnoException).code ?? (error instanceof Error ? error.message : String(error));
