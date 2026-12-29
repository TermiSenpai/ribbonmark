import type {
  Catalog,
  CatalogEntries,
  CatalogWork,
  Following,
  ImportDetail,
  WorkDetail,
} from "@app/api-contract";
import { describe, expect, test, vi } from "vitest";
import { extensionFile, type Page, sha256Of, site } from "./extension-files.ts";
import { picture, startServer } from "./helpers.ts";
import { workData } from "./import-files.ts";
import { epub } from "./zip.ts";

type Server = Awaited<ReturnType<typeof startServer>>;
const ID = "org.example.poems";

/** An extension that reads a list of works in JSON, with a key. */
const code = extensionFile(
  { settings: [{ type: "address", key: "url", label: "Dirección", required: true }] } as object,
  `
  const ask = async (path, { url }) => {
    const page = await fetch(resolveUrl(path, url), { auth: { user: "app", password: "key" } });
    if (!page.ok) throw new Error("no");
    return page.json();
  };
  export const getAccess = () => ({ auth: { user: "app", password: "key" } });
  export async function browse({ path, next }, settings) { return ask(path ?? "/works.json", settings); }
  export async function search({ text }, settings) { return ask("/works.json?q=" + text, settings); }
  export async function getWork({ work }, settings) { return ask("/" + work + ".json", settings); }
  export async function listChapters({ work }, settings) { return ask("/" + work + "/chapters.json", settings); }
  export async function getChapter({ work, chapter }, settings) {
    return ask("/" + work + "/" + chapter + ".json", settings);
  }`,
);

async function open(pages: Record<string, Page>) {
  const place = await site(pages);
  const asked = new Set<string | undefined>();
  for (const [path, page] of Object.entries(pages)) {
    (place.pages as Record<string, unknown>)[path] = (request: { headers: Record<string, string> }) => {
      asked.add(request.headers.authorization);
      return page;
    };
  }
  const server = await startServer();
  const source = { type: "file", code };
  await server.request("POST", "/admin/extensions", { source, sha256: sha256Of(code) });
  await server.request("PATCH", `/admin/extensions/${ID}`, { enabled: true, settings: { url: place.url } });
  return { server, place, asked };
}
const json = (value: unknown) => JSON.stringify(value);

const reviewed = (server: Server, id: string) =>
  vi.waitFor(
    async () => {
      const detail: ImportDetail = await server.get(`/imports/${id}`);
      expect(detail.state).toMatch(/ready|failed|done/);
      return detail;
    },
    { timeout: 15_000, interval: 50 },
  );

/** Accepts what was read, as somebody would who does not touch anything. */
async function accept(server: Server, id: string) {
  await reviewed(server, id);
  await server.request("POST", `/imports/${id}/finish`, { type: "each", units: [{ unit: 0 }] });
  const { works } = await vi.waitFor(
    async () => {
      const detail: ImportDetail = await server.get(`/imports/${id}`);
      expect(detail.state).toBe("done");
      return detail;
    },
    { timeout: 15_000, interval: 50 },
  );
  return works[0]!.id;
}

describe("works of other places", { timeout: 40_000 }, () => {
  test("a catalog is looked at, and it says which works are already here", async () => {
    const cover = await picture(900, 1200);
    const { server, place, asked } = await open({
      "/works.json": json({
        sections: [{ id: "/new.json", title: "Novedades" }],
        works: [
          { id: "sal", title: "La sal", authors: ["Inés"], cover: "https://elsewhere.example/a.png" },
          { id: "faro", title: "El faro", text: "EPUB" },
        ],
        next: "/more.json",
      }),
      "/cover.png": cover,
    });
    await server.request("POST", "/works", workData({ title: "La Sal", authors: ["Ines"] }));
    expect(await server.get("/catalogs")).toEqual([
      { id: ID, name: "Poemas", description: "Unos poemas.", canBrowse: true, canSearch: true },
    ] satisfies Catalog[]);
    const page: CatalogEntries = await server.get(`/catalogs/${ID}/entries`);
    expect(page.sections).toEqual([{ id: "/new.json", title: "Novedades", text: "" }]);
    expect(page.next).toBe("/more.json");
    expect(page.works.map(({ title, workId }) => [title, workId !== null])).toEqual([
      ["La sal", true],
      ["El faro", false],
    ]);
    const found: CatalogEntries = await server.get(`/catalogs/${ID}/entries?text=sal`);
    expect(found.works).toHaveLength(2);
    expect(place.asked.at(-1)).toBe("/works.json?q=sal");

    const pictureOf = (url: string) =>
      server.inject({ url: `/api/catalogs/${ID}/picture?url=${encodeURIComponent(url)}` });
    const small = await pictureOf(`${place.url}/cover.png`);
    expect([small.statusCode, small.headers["content-type"]]).toEqual([200, "image/webp"]);
    expect([...asked]).toEqual([`Basic ${Buffer.from("app:key").toString("base64")}`]);
    // Only where the extension can go.
    expect((await pictureOf("https://elsewhere.example/a.png")).statusCode).toBe(404);
    expect((await pictureOf(`${place.url}/works.json`)).statusCode).toBe(404);
  });

  test("a file comes to the imports, to be reviewed as if it had been sent", async () => {
    const { server, place } = await open({});
    const book = await epub({
      title: "El faro",
      author: "Inés",
      chapters: [
        ["Uno", "A."],
        ["Dos", "B."],
      ],
    });
    Object.assign(place.pages, {
      "/faro.json": json({
        id: "faro",
        title: "El faro",
        files: [
          { url: `${place.url}/faro.pdf`, name: "faro.pdf" },
          { url: `${place.url}/download?id=7`, name: "El faro", size: book.length },
        ],
      }),
      "/download": { headers: { "content-type": "application/epub+zip" }, body: book },
    });
    const work: CatalogWork = await server.get(`/catalogs/${ID}/work?work=faro`);
    expect(work).toMatchObject({
      files: [
        { name: "faro.pdf", size: null },
        { name: "El faro", size: book.length },
      ],
      chapters: [],
      workId: null,
    });
    expect(json(work)).not.toContain(place.url);
    const { body } = await server.request("POST", `/catalogs/${ID}/works`, {
      work: "faro",
      file: 1,
      follow: true,
    });
    const detail = await reviewed(server, body.id);
    expect(detail).toMatchObject({ state: "ready", name: "El faro", files: 1, units: [{ format: "epub" }] });
    const workId = await accept(server, body.id);
    // A file has no chapters that can come out later.
    expect(await server.get(`/works/${workId}/following`)).toBeNull();

    const lost = await server.request("POST", `/catalogs/${ID}/works`, {
      work: "faro",
      file: 0,
      follow: false,
    });
    expect(await reviewed(server, lost.body.id)).toMatchObject({
      state: "failed",
      error: "extension.unreachable",
    });
    const none = await server.request("POST", `/catalogs/${ID}/works`, {
      work: "faro",
      file: 5,
      follow: false,
    });
    expect(none.status).toBe(400);
  });

  test("chapters come with their pictures, and the new ones are added by themselves", async () => {
    const { server, place } = await open({});
    const chapters = [
      { id: "1", title: "La luz" },
      { id: "2", title: "La sal" },
    ];
    const publish = () => {
      Object.assign(place.pages, {
        "/faro.json": json({
          id: "faro",
          title: "El faro: uno",
          authors: ["Inés"],
          cover: `${place.url}/a.png`,
        }),
        "/faro/chapters.json": json(chapters),
        "/faro/1.json": json({
          html: '<p>Uno.</p><img src="a.png" alt="Mar"><img src="lost.png">',
          baseUrl: place.url,
        }),
        "/faro/2.json": json({ html: "<h2>Capítulo 1</h2><p>A</p><h2>Capítulo 2</h2><p>B</p>" }),
        "/faro/3.json": json({ html: "<p>Tres.</p>" }),
        "/a.png": { headers: { "content-type": "image/png" }, body: png },
      });
    };
    const png = await picture(40, 30);
    publish();
    const { body } = await server.request("POST", `/catalogs/${ID}/works`, {
      work: "faro",
      file: null,
      follow: true,
    });
    const detail = await reviewed(server, body.id);
    expect(detail).toMatchObject({
      state: "ready",
      units: [{ work: { title: "El faro: uno", authors: ["Inés"], status: "ongoing" }, hasCover: true }],
    });
    expect(detail.units[0]!.chapters.map(({ title }) => title)).toEqual(["La luz", "La sal"]);
    expect(detail.units[0]!.warnings).toHaveLength(1);
    const workId = await accept(server, body.id);
    expect(await server.get(`/works/${workId}/following`)).toMatchObject({
      source: "Poemas",
      active: true,
      error: null,
    } satisfies Partial<Following>);

    const check = async () =>
      (await server.request("POST", `/works/${workId}/following/check`)).body.chapters;
    expect(await check()).toBe(0);
    chapters.push({ id: "3", title: "La niebla" });
    publish();
    expect(await check()).toBe(1);
    const titles = async () =>
      ((await server.get(`/works/${workId}`)) as WorkDetail).chapters.map(({ title, isNew }) => [
        title,
        isNew,
      ]);
    await vi.waitFor(async () => expect(await titles()).toHaveLength(3), { timeout: 15_000 });
    expect((await titles()).at(-1)).toEqual(["La niebla", true]);
    // Nobody has to review it, nor sees it among the imports.
    await vi.waitFor(async () => expect(await check()).toBe(0));
    expect(await server.get("/imports")).toHaveLength(1);
    expect(await titles()).toHaveLength(3);

    // One that cannot be reached is told, and tried again.
    delete (place.pages as Record<string, unknown>)["/faro/chapters.json"];
    await vi.waitFor(async () => {
      expect(await check()).toBe(0);
      expect(await server.get(`/works/${workId}/following`)).toMatchObject({
        error: "extension.unreachable",
      });
    });
    chapters.push({ id: "4", title: "Sin texto" });
    publish();
    expect(await check()).toBe(1);
    await vi.waitFor(async () =>
      expect(await server.get(`/works/${workId}/following`)).toMatchObject({
        error: "extension.unreachable",
      }),
    );
    expect(await titles()).toHaveLength(3);
    await server.request("DELETE", `/works/${workId}/following`);
    expect(await server.get(`/works/${workId}/following`)).toBeNull();
  });

  test("a comic comes as pages, in their order", async () => {
    const { server, place } = await open({});
    const page = async (color: string) => ({
      headers: { "content-type": "image/png" },
      body: await picture(60, 90, color),
    });
    Object.assign(place.pages, {
      "/kumo.json": json({ id: "kumo", title: "Kumo" }),
      "/kumo/chapters.json": json([{ id: "1", title: "" }]),
      "/kumo/1.json": json({ pages: Array.from({ length: 11 }, (_, index) => `${place.url}/p${index}`) }),
      ...Object.fromEntries(
        await Promise.all(
          Array.from({ length: 11 }, async (_, index) => [`/p${index}`, await page(`#0000${index + 10}`)]),
        ),
      ),
    });
    const { body } = await server.request("POST", `/catalogs/${ID}/works`, {
      work: "kumo",
      file: null,
      follow: false,
    });
    const workId = await accept(server, body.id);
    const work: WorkDetail = await server.get(`/works/${workId}`);
    expect(work).toMatchObject({ kind: "comic", chapters: [{ pages: 11 }] });
    expect(await server.get(`/works/${workId}/following`)).toBeNull();
  });

  test("the task of the server looks at what it is time for, and stopping it does not wait", async () => {
    const { server, place } = await open({});
    Object.assign(place.pages, {
      "/faro.json": json({ id: "faro", title: "El faro" }),
      "/faro/chapters.json": json([{ id: "1", title: "Uno" }]),
      "/faro/1.json": json({ html: "<p>Uno.</p>" }),
      "/faro/2.json": json({ html: "<p>Dos.</p>" }),
    });
    const { body } = await server.request("POST", `/catalogs/${ID}/works`, {
      work: "faro",
      file: null,
      follow: true,
    });
    const workId = await accept(server, body.id);
    (place.pages as Record<string, string>)["/faro/chapters.json"] = json([
      { id: "1", title: "Uno" },
      { id: "2", title: "Dos" },
    ]);
    await server.request("POST", "/admin/tasks/catalogs");
    expect(await server.get("/admin/tasks")).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: "catalogs", state: "done", amount: 1 })]),
    );
    await vi.waitFor(
      async () => expect(((await server.get(`/works/${workId}`)) as WorkDetail).chapters).toHaveLength(2),
      { timeout: 15_000 },
    );
  });

  test("only for whoever adds works, and only what is on", async () => {
    const { server } = await open({ "/works.json": json({}) });
    const reader = await server.addPerson("Leo");
    for (const url of [
      "/catalogs",
      `/catalogs/${ID}/entries`,
      `/catalogs/${ID}/picture?url=https://a.example`,
    ]) {
      expect((await reader.request("GET", url)).status, url).toBe(403);
    }
    await server.request("PATCH", `/admin/extensions/${ID}`, { enabled: false });
    expect(await server.get("/catalogs")).toEqual([]);
    expect((await server.request("GET", `/catalogs/${ID}/entries`)).status).toBe(404);
  });
});
