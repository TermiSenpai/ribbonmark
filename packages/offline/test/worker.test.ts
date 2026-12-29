import { beforeEach, expect, test, vi } from "vitest";
import { enter, personCache } from "../src/device.ts";
import { type Shell, ShellKeeper } from "../src/shell-keeper.ts";
import { MemoryCaches } from "../src/testing.ts";

const HOST = "http://localhost";
const shell: Shell = { version: "2", files: ["/", "/look.js?v=2", "/assets/app-2.js"] };
let caches: MemoryCaches;
let network: (path: string) => Response | Promise<Response>;
let asked: string[];

const fetcher = async (request: RequestInfo | URL) => {
  const url = new URL(request instanceof Request ? request.url : String(request), HOST);
  asked.push(url.pathname + url.search);
  return network(url.pathname + url.search);
};
const keeper = (of: Shell = shell) =>
  new ShellKeeper({ shell: of, caches, fetcher: fetcher as typeof fetch, origin: HOST, patienceMs: 20 });
const page = (path: string) => {
  const request = new Request(HOST + path);
  Object.defineProperty(request, "mode", { value: "navigate" });
  return request;
};
const textOf = async (response: Promise<Response> | null) => (await response)?.text();
const noNetwork = () => {
  throw new TypeError("Failed to fetch");
};

beforeEach(() => {
  caches = new MemoryCaches();
  asked = [];
  network = (path) => new Response(`network ${path}`);
});

test("opens any page of the app without the server", async () => {
  await keeper().install();
  network = noNetwork;
  expect(await textOf(keeper().answer(page("/read/c1")))).toBe("network /");
  expect(await textOf(keeper().answer(new Request(`${HOST}/assets/app-2.js`)))).toBe(
    "network /assets/app-2.js",
  );
  expect(await textOf(keeper().answer(new Request(`${HOST}/look.js?v=2`)))).toBe("network /look.js?v=2");
});

test("with the server, a page is always the one that it serves now", async () => {
  await keeper().install();
  network = () => new Response("a newer page");
  expect(await textOf(keeper().answer(page("/library")))).toBe("a newer page");
});

test("does not wait for a server that does not answer", async () => {
  await keeper().install();
  network = () => new Promise(() => {});
  expect(await textOf(keeper().answer(page("/")))).toBe("network /");
});

test("the next pages do not wait for it again", async () => {
  await keeper().install();
  network = () => new Promise(() => {});
  const one = keeper();
  await one.answer(page("/"));
  asked = [];
  expect(await textOf(one.answer(page("/library")))).toBe("network /");
  expect(asked).toEqual([]);
});

test("a server that fails is no reason to not open the app", async () => {
  await keeper().install();
  network = () => new Response("Bad gateway", { status: 502 });
  expect(await textOf(keeper().answer(page("/")))).toBe("network /");
});

test("a file that is not among the first ones is kept once it has been used", async () => {
  await keeper().install();
  await keeper().answer(new Request(`${HOST}/assets/greek-1.woff2`));
  network = noNetwork;
  expect(await textOf(keeper().answer(new Request(`${HOST}/assets/greek-1.woff2`)))).toBe(
    "network /assets/greek-1.woff2",
  );
});

test("installing a version does not ask again for what the one before had", async () => {
  await keeper({ version: "1", files: ["/", "/assets/same.js"] }).install();
  asked = [];
  await keeper({ version: "2", files: ["/", "/assets/same.js", "/assets/new.js"] }).install();
  expect(asked).toEqual(["/", "/assets/new.js"]);
});

test("a version that could not be installed whole is not used", async () => {
  network = (path) =>
    path === "/assets/app-2.js" ? new Response(null, { status: 404 }) : new Response("ok");
  await expect(keeper().install()).rejects.toThrow();
  expect(await caches.keys()).toEqual([]);
});

test("keeps the version before for the pages that are still open, and no more", async () => {
  for (const version of ["1", "2", "3"]) await keeper({ version, files: ["/"] }).install();
  await caches.open("person:ada");
  await keeper({ version: "3", files: ["/"] }).activate();
  expect(await caches.keys()).toEqual(["shell:2", "shell:3", "person:ada"]);
});

test("does not touch what is asked to the server", async () => {
  expect(keeper().answer(new Request(`${HOST}/api/works`))).toBeNull();
  expect(keeper().answer(new Request(`${HOST}/api/works/1/cover`, { method: "PUT" }))).toBeNull();
  expect(keeper().answer(new Request("https://elsewhere.example/a.js"))).toBeNull();
  // Downloads of the browser, that go to the disk and not to a page.
  expect(keeper().answer(page("/api/works/1/export?format=epub"))).toBeNull();
});

test("media that was downloaded comes from the device", async () => {
  await enter(caches, "ada");
  await (await caches.open(personCache("ada"))).put("/api/assets/a1", new Response("on the device"));
  expect(await textOf(keeper().answer(new Request(`${HOST}/api/assets/a1`)))).toBe("on the device");
  expect(asked).toEqual([]);
});

test("another size is asked to the server, and without it the one on the device will do", async () => {
  await enter(caches, "ada");
  await (await caches.open(personCache("ada"))).put("/api/assets/a1", new Response("on the device"));
  const small = () => keeper().answer(new Request(`${HOST}/api/assets/a1/size/320`));
  expect(await textOf(small())).toBe("network /api/assets/a1/size/320");
  network = noNetwork;
  expect(await textOf(small())).toBe("on the device");
});

test("the one on the device does not wait for a server that does not answer, and the next ones not even that", async () => {
  await enter(caches, "ada");
  await (await caches.open(personCache("ada"))).put("/api/assets/a1", new Response("on the device"));
  network = () => new Promise(() => {});
  const one = keeper();
  const small = () => textOf(one.answer(new Request(`${HOST}/api/assets/a1/size/320`)));
  expect(await small()).toBe("on the device");
  asked = [];
  expect(await small()).toBe("on the device");
  expect(asked).toEqual([]);
});

test("a proxy without its server behind is no picture", async () => {
  await enter(caches, "ada");
  await (await caches.open(personCache("ada"))).put("/api/assets/a1", new Response("on the device"));
  network = () => new Response("Bad gateway", { status: 502 });
  expect(await textOf(keeper().answer(new Request(`${HOST}/api/assets/a1/size/320`)))).toBe("on the device");
});

test("what one person downloaded is not shown to another", async () => {
  await (await caches.open(personCache("ada"))).put("/api/assets/a1", new Response("hers"));
  await enter(caches, "blas");
  network = noNetwork;
  await expect(keeper().answer(new Request(`${HOST}/api/assets/a1`))).rejects.toThrow();
});

test("a video on the device can be moved to any point", async () => {
  await enter(caches, "ada");
  await (await caches.open(personCache("ada"))).put("/api/assets/v1", new Response("0123456789"));
  const request = new Request(`${HOST}/api/assets/v1`, { headers: { range: "bytes=4-6" } });
  const part = await keeper().answer(request);
  expect(part?.status).toBe(206);
  expect(await part?.text()).toBe("456");
});

test("does not leave the page waiting if the caches cannot be used", async () => {
  vi.spyOn(caches, "open").mockRejectedValue(new Error("blocked"));
  vi.spyOn(caches, "match").mockRejectedValue(new Error("blocked"));
  expect(await textOf(keeper().answer(page("/")))).toBe("network /");
  expect(await textOf(keeper().answer(new Request(`${HOST}/api/assets/a1`)))).toBe("network /api/assets/a1");
});
