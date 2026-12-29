import { createApiClient } from "@app/api-contract";
import { MemoryCaches } from "@app/offline/testing";
import { beforeEach, expect, test } from "vitest";
import { offlineFetch } from "../src/offline/answers.ts";
import { Connection } from "../src/offline/connection.ts";

let caches: MemoryCaches;
let connection: Connection;
let network: (path: string) => Response | Promise<Response>;
let asked: string[];
let person: string | null;

const never = () => new Promise<Response>(() => {});
const noNetwork = () => {
  throw new TypeError("Failed to fetch");
};
const json = (value: unknown, status = 200) => Response.json(value, { status });
const fetchOf = (patienceMs = 20, limitMs = 60) =>
  offlineFetch({
    fetcher: (async (path: string) => {
      asked.push(path);
      return network(path);
    }) as typeof fetch,
    caches,
    connection,
    person: () => person,
    patienceMs,
    limitMs,
  });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  caches = new MemoryCaches();
  connection = new Connection();
  asked = [];
  person = "ada";
  network = () => json(["fresh"]);
});

test("without connection gives what the server said the last time", async () => {
  const ask = fetchOf();
  await ask("/api/works");
  network = noNetwork;
  expect(await (await ask("/api/works")).json()).toEqual(["fresh"]);
  expect(connection.isOnline).toBe(false);
});

test("does not keep waiting for a server that is out of reach", async () => {
  await fetchOf()("/api/works");
  network = never;
  const start = performance.now();
  expect(await (await fetchOf()("/api/works")).json()).toEqual(["fresh"]);
  expect(performance.now() - start).toBeLessThan(55);
  expect(connection.isOnline).toBe(false);
});

test("once it is known that there is no connection, the server is not asked again for what is kept", async () => {
  const ask = fetchOf();
  await ask("/api/works");
  connection.set(false);
  asked = [];
  await ask("/api/works");
  expect(asked).toEqual([]);
});

test("a server that is only slow gets more time from then on", async () => {
  const ask = fetchOf(10, 500);
  await ask("/api/works");
  network = () => wait(40).then(() => json(["slow"]));
  expect(await (await ask("/api/works")).json()).toEqual(["fresh"]);
  await wait(60);
  // It did answer, so there is a connection, and what it said is what is kept.
  expect(connection.isOnline).toBe(true);
  expect(await (await ask("/api/works")).json()).toEqual(["slow"]);
  expect(connection.isOnline).toBe(true);
});

test("what is not kept fails as any request without network", async () => {
  network = noNetwork;
  await expect(fetchOf()("/api/works/w1")).rejects.toThrow(TypeError);
  network = never;
  await expect(fetchOf()("/api/works/w1")).rejects.toThrow(TypeError);
  expect(connection.isOnline).toBe(false);
});

test("once it is known that the server is away, what is not kept is given up sooner", async () => {
  network = never;
  connection.set(false);
  const ask = offlineFetch({
    fetcher: (async (path: string) => network(path)) as typeof fetch,
    caches,
    connection,
    person: () => person,
    limitMs: 5000,
    awayLimitMs: 30,
  });
  const start = performance.now();
  await expect(ask("/api/works/w1")).rejects.toThrow(TypeError);
  expect(performance.now() - start).toBeLessThan(1000);
  // Also if it is found out while it waits.
  connection.set(true);
  const asking = ask("/api/works/w1");
  setTimeout(() => connection.set(false), 10);
  await expect(asking).rejects.toThrow(TypeError);
  expect(performance.now() - start).toBeLessThan(2000);
});

test("only keeps what the app opens with, and what was already kept", async () => {
  const ask = fetchOf();
  await ask("/api/works/w1");
  await ask("/api/me/preferences");
  await ask("/api/admin/people");
  const cache = await caches.open("person:ada");
  const kept = async () => (await cache.keys()).map(({ url }) => new URL(url).pathname);
  expect(await kept()).toEqual(["/api/me/preferences"]);

  await cache.put("/api/works/w1", json("downloaded"));
  await ask("/api/works/w1");
  expect(await (await cache.match("/api/works/w1"))?.json()).toEqual(["fresh"]);
});

test("everything that the app opens with is kept, as the client asks for it", async () => {
  const api = createApiClient({ fetcher: fetchOf() });
  const opening = [
    api.getSession,
    api.listWorks,
    api.listLists,
    api.listLibraries,
    api.listAnnotations,
    api.getReaderSettings,
    api.getPreferences,
    api.getActivity,
    () => api.listSessions({ from: "2026-01-01", to: "2026-01-31" }),
  ];
  // What is answered here is not what the client expects, but it is kept all the same.
  await Promise.allSettled(opening.map((ask) => ask()));
  expect(asked).toHaveLength(opening.length);
  expect(await (await caches.open("person:ada")).keys()).toHaveLength(opening.length);
});

test("an error of the server is not kept, and it is not a lack of connection", async () => {
  const ask = fetchOf();
  await ask("/api/works");
  network = () => json({ error: "server.unexpected" }, 500);
  expect((await ask("/api/works")).status).toBe(500);
  expect(connection.isOnline).toBe(true);
  network = noNetwork;
  expect(await (await ask("/api/works")).json()).toEqual(["fresh"]);
});

test("a proxy whose server is stopped is as good as no connection", async () => {
  network = () => new Response("Bad gateway", { status: 502 });
  await expect(fetchOf()("/api/works")).rejects.toThrow(TypeError);
  expect(connection.isOnline).toBe(false);
});

test("what one person did is not given to another", async () => {
  const ask = fetchOf();
  await ask("/api/works");
  person = "blas";
  network = noNetwork;
  await expect(ask("/api/works")).rejects.toThrow(TypeError);
});

test("an answer that arrives when somebody else has come in is not kept for them", async () => {
  network = () => wait(10).then(() => json(["of ada"]));
  const asking = fetchOf(100, 200)("/api/works");
  person = "blas";
  await asking;
  expect(await (await caches.open("person:blas")).keys()).toEqual([]);
});

test("changes are only sent, and say whether there is a connection", async () => {
  const ask = fetchOf();
  network = noNetwork;
  await expect(ask("/api/works/w1/state", { method: "PUT" })).rejects.toThrow(TypeError);
  expect(connection.isOnline).toBe(false);
  network = () => new Response(null, { status: 204 });
  await ask("/api/library/refresh", { method: "POST" });
  expect(connection.isOnline).toBe(true);
});

test("a request that was given up says nothing about the connection", async () => {
  network = () => Promise.reject(new DOMException("Aborted", "AbortError"));
  const signal = AbortSignal.abort();
  await expect(fetchOf()("/api/search?q=a", { signal })).rejects.toThrow("Aborted");
  expect(connection.isOnline).toBe(true);
});

test("a page that is not secure has no caches, and works with connection", async () => {
  const ask = offlineFetch({
    fetcher: (async () => json(["fresh"])) as unknown as typeof fetch,
    caches: undefined,
    connection,
    person: () => person,
  });
  expect(await (await ask("/api/works")).json()).toEqual(["fresh"]);
});

test("tells whoever listens when the connection changes, and only then", () => {
  const seen: boolean[] = [];
  const stop = connection.subscribe(() => seen.push(connection.isOnline));
  connection.set(true);
  connection.set(false);
  connection.set(false);
  connection.set(true);
  stop();
  connection.set(false);
  expect(seen).toEqual([false, true]);
});
