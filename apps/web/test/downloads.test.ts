import type { ContentDocument, Media } from "@app/content";
import { MemoryCaches } from "@app/offline/testing";
import { beforeEach, expect, test } from "vitest";
import { type DownloadPlan, Downloads, urlsOf } from "../src/offline/downloads.ts";

const everything: DownloadPlan = { chapterIds: null, pictures: "original", sounds: true };
const document = (...media: Media[]): ContentDocument => ({
  version: 1,
  blocks: [
    { id: "p", type: "paragraph", content: [{ type: "text", text: "Zarpamos." }] },
    ...media.map((item, index) => ({ id: `m${index}`, type: "media" as const, media: item })),
  ],
  footnotes: [],
});
const image = (src: string, fields: Partial<Media> = {}) =>
  ({ kind: "image", src, alt: "", ...fields }) as Media;

let caches: MemoryCaches;
let person: string | null;
let server: Map<string, unknown>;
let asked: string[];
let onAsk: (path: string) => void | Promise<void>;
let revisions: Record<string, number>;

/** A work with as many chapters as said, each one with a picture. */
function publish(count: number) {
  revisions = Object.fromEntries(
    Array.from({ length: count }, (_, index) => [`c${index + 1}`, revisions[`c${index + 1}`] ?? 1]),
  );
  for (const id of Object.keys(revisions)) {
    server.set(`/api/chapters/${id}`, { id, document: document(image(`picture-${id}`)) });
    server.set(`/api/assets/picture-${id}`, "12345");
  }
  server.set("/api/works/w", { id: "w", title: "La sal", coverAssetId: "cover", readingProfile: "flow" });
  server.set("/api/works/w/media", []);
  server.set("/api/assets/cover/size/640", "cover");
}

const fetcher = (async (path: string, init?: RequestInit) => {
  asked.push(path);
  await onAsk(path);
  if (init?.signal?.aborted) throw new DOMException("Aborted", "AbortError");
  if (path === "/api/works/w/sizes" && server.has("/api/works/w"))
    return Response.json(
      Object.entries(revisions).map(([id, revision]) => ({ id, revision, text: 1, pictures: 5, sounds: 0 })),
    );
  const found = server.get(path);
  if (found === undefined) return new Response(null, { status: 404 });
  return typeof found === "string"
    ? new Response(found, { headers: { "content-type": "image/png", "content-length": `${found.length}` } })
    : Response.json(found);
}) as typeof fetch;

const create = async () => {
  const downloads = new Downloads({ caches, fetcher, person: () => person });
  await downloads.load();
  return downloads;
};
const kept = async (who = "ada") =>
  (await (await caches.open(`person:${who}`)).keys()).map(({ url }) => new URL(url).pathname).sort();
const work = { id: "w", title: "La sal" };

beforeEach(() => {
  caches = new MemoryCaches();
  person = "ada";
  server = new Map();
  asked = [];
  onAsk = () => {};
  revisions = {};
  publish(2);
});

test("downloads a whole work, with what its pages need", async () => {
  const downloads = await create();
  await downloads.add(work, everything);
  expect(downloads.of("w")).toMatchObject({ state: "ready", total: 2, done: 2 });
  expect(await kept()).toEqual([
    "/api/assets/cover/size/640",
    "/api/assets/picture-c1",
    "/api/assets/picture-c2",
    "/api/chapters/c1",
    "/api/chapters/c2",
    "/api/works/w",
    "/api/works/w/media",
    "/offline/works/w",
  ]);
  expect(downloads.of("w")!.bytes.pictures).toBe(15);
});

test("is remembered the next time", async () => {
  await (await create()).add(work, everything);
  asked = [];
  const again = await create();
  expect(again.of("w")).toMatchObject({ title: "La sal", state: "ready", done: 2 });
  await again.refresh();
  // What has not changed is not asked for again.
  expect(asked.filter((path) => /chapters|assets/.test(path))).toEqual([]);
});

test("goes on from where it was cut", async () => {
  const downloads = await create();
  onAsk = (path) => {
    if (path === "/api/assets/picture-c2") throw new TypeError("Failed to fetch");
  };
  await downloads.add(work, everything);
  expect(downloads.of("w")).toMatchObject({ state: "waiting", total: 2, done: 1 });
  onAsk = () => {};
  asked = [];
  await downloads.refresh();
  expect(downloads.of("w")).toMatchObject({ state: "ready", done: 2 });
  expect(asked).not.toContain("/api/assets/picture-c1");
});

test("a chapter is not given as downloaded until all of it is", async () => {
  const downloads = await create();
  onAsk = (path) => {
    if (path === "/api/assets/picture-c1") throw new TypeError("Failed to fetch");
  };
  await downloads.add(work, everything);
  expect(await kept()).not.toContain("/api/chapters/c1");
  expect(downloads.has("c1")).toBe(false);
});

test("a corrected chapter is downloaded again, and its old picture goes away", async () => {
  const downloads = await create();
  await downloads.add(work, everything);
  revisions.c1 = 2;
  server.set("/api/chapters/c1", { id: "c1", document: document(image("another")) });
  server.set("/api/assets/another", "new");
  asked = [];
  await downloads.refresh();
  expect(asked).not.toContain("/api/chapters/c2");
  expect(await kept()).toContain("/api/assets/another");
  expect(await kept()).not.toContain("/api/assets/picture-c1");
});

test("new chapters come only to whoever wanted the whole work", async () => {
  const downloads = await create();
  await downloads.add(work, everything);
  publish(3);
  await downloads.refresh();
  expect(downloads.of("w")).toMatchObject({ total: 3, done: 3 });

  await downloads.remove("w");
  await downloads.add(work, { ...everything, chapterIds: ["c2"] });
  publish(4);
  await downloads.refresh();
  expect(downloads.of("w")).toMatchObject({ total: 1, done: 1 });
  expect(downloads.has("c2")).toBe(true);
  expect(downloads.has("c4")).toBe(false);
});

test("chapters are added to what was already there", async () => {
  const downloads = await create();
  await downloads.add(work, { ...everything, chapterIds: ["c1"] });
  await downloads.add(work, { ...everything, chapterIds: ["c2"] });
  expect(downloads.of("w")).toMatchObject({ total: 2, done: 2 });
  await downloads.add(work, everything);
  await downloads.add(work, { ...everything, chapterIds: ["c1"] });
  expect(downloads.of("w")!.plan.chapterIds).toBeNull();
});

test("one chapter can be taken away", async () => {
  const downloads = await create();
  await downloads.add(work, everything);
  await downloads.removeChapters("w", ["c1"]);
  expect(downloads.has("c1")).toBe(false);
  expect(downloads.of("w")).toMatchObject({ state: "ready", total: 1 });
  expect(await kept()).not.toContain("/api/assets/picture-c1");
  // It was the whole work: what is published later is still wanted, and what was taken away is not.
  publish(3);
  await downloads.refresh();
  expect([...downloads.of("w")!.chapterIds]).toEqual(["c2", "c3"]);
  await downloads.add(work, { ...everything, chapterIds: ["c1"] });
  expect(downloads.has("c1")).toBe(true);
});

test("without chapters there is no download", async () => {
  const downloads = await create();
  await downloads.add(work, { ...everything, chapterIds: ["c1", "c2"] });
  await downloads.removeChapters("w", ["c1", "c2"]);
  expect(downloads.of("w")).toBeUndefined();
  await downloads.add(work, everything);
  await downloads.removeChapters("w", ["c1", "c2"]);
  expect(await kept()).toEqual([]);
});

test("removing it leaves nothing", async () => {
  const downloads = await create();
  await downloads.add(work, everything);
  await downloads.remove("w");
  expect(await kept()).toEqual([]);
  expect((await create()).list).toEqual([]);
});

test("removing it while it is being downloaded leaves nothing either", async () => {
  const downloads = await create();
  let arrived = () => {};
  const isThere = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  let go = () => {};
  const gate = new Promise<void>((resolve) => {
    go = resolve;
  });
  onAsk = async (path) => {
    if (path !== "/api/assets/picture-c1") return;
    arrived();
    await gate;
  };
  const adding = downloads.add(work, everything);
  await isThere;
  const removing = downloads.remove("w");
  go();
  await Promise.all([adding, removing]);
  expect(await kept()).toEqual([]);
});

test("stops while it is paused", async () => {
  const downloads = await create();
  await downloads.add(work, { ...everything, chapterIds: ["c1"] });
  await downloads.pause("w");
  asked = [];
  await downloads.refresh();
  expect(asked).toEqual([]);
  expect(downloads.of("w")!.state).toBe("ready");
  await downloads.add(work, everything);
  expect(downloads.of("w")).toMatchObject({ paused: false, done: 2 });
});

test("a work that cannot be seen any more is taken off the device", async () => {
  const downloads = await create();
  await downloads.add(work, everything);
  server.clear();
  await downloads.refresh();
  expect(downloads.list).toEqual([]);
  expect(await kept()).toEqual([]);
});

test("a picture that is missing on the server does not stop the rest", async () => {
  server.delete("/api/assets/picture-c1");
  const downloads = await create();
  await downloads.add(work, everything);
  expect(downloads.of("w")).toMatchObject({ state: "ready", done: 2 });
});

test("says that there is no room, and does not insist by itself", async () => {
  const downloads = await create();
  const cache = await caches.open("person:ada");
  const put = cache.put.bind(cache);
  cache.put = async (request, response) => {
    if (String(request).includes("picture-c2")) throw new DOMException("Full", "QuotaExceededError");
    return put(request, response);
  };
  await downloads.add(work, everything);
  expect(downloads.of("w")).toMatchObject({ state: "full", done: 1 });
  asked = [];
  await downloads.refresh();
  expect(asked).toEqual([]);
  cache.put = put;
  await downloads.resume("w");
  expect(downloads.of("w")!.state).toBe("ready");
});

test("what the browser has deleted by itself is noticed and downloaded again", async () => {
  const downloads = await create();
  await downloads.add(work, everything);
  await (await caches.open("person:ada")).delete("/api/assets/picture-c2");
  await downloads.check();
  expect(downloads.of("w")).toMatchObject({ done: 1, state: "waiting" });
  await downloads.refresh();
  expect(downloads.of("w")).toMatchObject({ done: 2, state: "ready" });
});

test("each person has their own", async () => {
  await (await create()).add(work, everything);
  person = "blas";
  expect((await create()).list).toEqual([]);
});

test("changing the quality changes what there is", async () => {
  server.set("/api/assets/picture-c1/size/1280", "123");
  server.set("/api/assets/picture-c2/size/1280", "123");
  const downloads = await create();
  await downloads.add(work, everything);
  await downloads.add(work, { ...everything, pictures: "light" });
  expect((await kept()).filter((path) => path.includes("picture"))).toEqual([
    "/api/assets/picture-c1/size/1280",
    "/api/assets/picture-c2/size/1280",
  ]);
});

test("asks for each media as the reader will", () => {
  const video: Media = { kind: "video", src: "v", alt: "", poster: "p", captions: "s" };
  const audio: Media = { kind: "audio", src: "a", alt: "" };
  const tall = image("tall", { width: 800, height: 5000 });
  const all = document(image("i"), image("g", { animated: true }), video, audio, tall);
  const paths = (plan: Partial<DownloadPlan>, profile: "flow" | "strip" = "flow") =>
    urlsOf(all, { ...everything, ...plan }, profile).map((url) => url.replace("/api/assets/", ""));
  expect(paths({})).toEqual(["i", "g", "g/still", "p", "s", "v", "a", "tall"]);
  expect(paths({ pictures: "light", sounds: false })).toEqual([
    "i/size/1280",
    "g",
    "g/still",
    "p/size/1280",
    "s",
    "tall/size/1280",
  ]);
  // On its own the picture would be too much for a phone.
  expect(paths({}, "strip").slice(-4)).toEqual(["tall", "tall/slice/0", "tall/slice/1", "tall/slice/2"]);
  expect(paths({ pictures: "light" }, "strip").slice(-3)).toEqual([
    "tall/slice/0",
    "tall/slice/1",
    "tall/slice/2",
  ]);
});
