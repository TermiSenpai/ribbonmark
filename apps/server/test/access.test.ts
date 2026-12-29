import { join } from "node:path";
import fastify from "fastify";
import { expect, test } from "vitest";
import { type GuardOptions, guardRoutes } from "../src/accounts/guard.ts";
import { sampleWork, startServer, temporaryFolder, writeWork } from "./helpers.ts";

/** Two libraries with a work each. One reader has the first; one editor, the second. */
async function twoLibraries() {
  const root = await temporaryFolder();
  const sample = await sampleWork();
  await writeWork(join(root, "one"), { ...sample, "work.yaml": 'title: "Uno"\nageRating: 7\n' });
  await writeWork(join(root, "two"), { ...sample, "work.yaml": 'title: "Dos"\n' });
  const server = await startServer({ linkedFolders: [join(root, "one"), join(root, "two")] });
  const works = await server.get("/works");
  const [one, two] = works as { id: string; title: string; coverAssetId: string }[];
  const { body: other } = await server.request("POST", "/admin/libraries", { name: "Otra" });
  const moved = await server.request("PUT", `/works/${two!.id}/library`, { libraryId: other.id });
  expect(moved.status).toBe(204);
  const reader = await server.addPerson("Teo");
  const editor = await server.addPerson("Vera", { role: "editor", libraryIds: [other.id] });
  const chapterOf = async (id: string) => (await server.get(`/works/${id}`)).chapters[0].id as string;
  return { server, one: one!, two: two!, other: other.id as string, reader, editor, chapterOf };
}

const position = (chapterId: string) => ({
  locator: {
    chapterId,
    contentRevision: 1,
    target: { type: "page", pageId: "", index: 0 },
    chapterProgress: 0.5,
  },
  readAt: new Date().toISOString(),
  finished: false,
});

test("a route that does not say who can use it is refused", () => {
  const app = fastify();
  guardRoutes(app, {} as GuardOptions);
  expect(() => app.get("/open", { config: { access: "anyone" } }, () => "")).not.toThrow();
  expect(() => app.get("/forgotten", () => "")).toThrow("/forgotten");
});

test("without an account there is nothing to see", async () => {
  const { get, as } = await startServer();
  const [nobody, somebody] = [as(null), "nope"];
  const reads = ["works", "lists", "search?q=sal", "me/data", "me/account", "annotations", "libraries"];
  const writes = ["trash", "folders", "imports", "creations", "admin/people", "admin/libraries"];
  for (const url of [...reads, ...writes, `works/${somebody}`, `chapters/${somebody}`, `assets/${somebody}`])
    expect([url, await nobody.request("GET", `/${url}`)]).toEqual([
      url,
      { status: 401, body: { error: "account.required" } },
    ]);
  expect(await nobody.get("/health")).toEqual({ status: "ok" });
  expect(await get("/libraries")).toEqual([{ id: "main", name: "" }]);
});

test("a work of another library does not exist", async () => {
  const { server, one, two, reader, chapterOf } = await twoLibraries();
  expect((await reader.get("/works")).map(({ title }: { title: string }) => title)).toEqual(["Uno"]);
  const chapter = await chapterOf(two.id);
  const session = {
    chapterId: chapter,
    day: "2026-12-28",
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    seconds: 60,
    words: 100,
    pages: 0,
    finished: false,
  };
  const { blocks } = (await server.get(`/chapters/${chapter}`)).document;
  const point = { blockId: blocks[0].id, offset: 0 };
  const note = {
    chapterId: chapter,
    kind: "bookmark",
    color: null,
    note: "",
    anchor: { contentRevision: 1, start: point, end: point, quote: "", before: "", after: "", progress: 0 },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const list = crypto.randomUUID();
  await reader.request("PUT", `/lists/${list}`, { name: "Mías", rules: null });
  const hidden = [
    ["GET", `/works/${two.id}`],
    ["GET", `/works/${two.id}/media`],
    ["GET", `/works/${two.id}/export?format=epub`],
    ["PUT", `/works/${two.id}/state`, { state: "paused" }],
    ["PUT", `/works/${two.id}/review`, { rating: 5, text: "" }],
    ["PUT", `/works/${two.id}/data`, {}],
    ["GET", `/chapters/${chapter}`],
    ["GET", `/chapters/${chapter}/draft`],
    ["PUT", `/chapters/${chapter}/position`, position(chapter)],
    ["GET", `/assets/${two.coverAssetId}`],
    ["GET", `/assets/${two.coverAssetId}/still`],
    ["GET", `/assets/${two.coverAssetId}/size/320`],
    ["PUT", `/lists/${list}/works`, { workIds: [two.id] }],
    ["PUT", `/me/activity/sessions/${crypto.randomUUID()}`, session],
    ["PUT", `/annotations/${crypto.randomUUID()}`, note],
  ] as const;
  for (const [method, url, body] of hidden) {
    const { status } = await reader.request(method, url, body);
    expect([url, status]).toEqual([url, 404]);
  }
  const found = await reader.get("/search?q=farero");
  expect(new Set(found.passages.map(({ workId }: { workId: string }) => workId))).toEqual(new Set([one.id]));
  const all = await server.get("/search?q=farero");
  expect(new Set(all.passages.map(({ workId }: { workId: string }) => workId)).size).toBe(2);
});

test("what someone read and noted is not shown while they cannot see the work, and comes back", async () => {
  const { server, one, two, other, reader, chapterOf } = await twoLibraries();
  const libraries = (libraryIds: string[]) =>
    server.request("PUT", `/admin/people/${reader.userId}`, { role: "reader", maxAge: null, libraryIds });
  await libraries(["main", other]);
  const chapter = await chapterOf(two.id);
  expect((await reader.request("PUT", `/chapters/${chapter}/position`, position(chapter))).status).toBe(204);
  const session = {
    chapterId: chapter,
    day: "2026-12-28",
    seconds: 60,
    words: 100,
    pages: 0,
    finished: false,
  };
  const now = new Date().toISOString();
  await reader.request("PUT", `/me/activity/sessions/${crypto.randomUUID()}`, {
    ...session,
    startedAt: now,
    updatedAt: now,
  });
  const list = crypto.randomUUID();
  await reader.request("PUT", `/lists/${list}`, { name: "Mías", rules: null });
  await reader.request("PUT", `/lists/${list}/works`, { workIds: [two.id, one.id] });

  await libraries(["main"]);
  expect(await reader.get("/me/activity/sessions")).toEqual([]);
  expect((await reader.get("/lists"))[0].workIds).toEqual([one.id]);
  // What is not shown is not lost when the rest changes.
  await reader.request("PUT", `/lists/${list}/works`, { workIds: [] });

  await libraries(["main", other]);
  expect(await reader.get("/me/activity/sessions")).toHaveLength(1);
  expect((await reader.get("/lists"))[0].workIds).toEqual([two.id]);
  expect((await reader.get(`/works/${two.id}`)).reading).not.toBeNull();
});

test("a child only sees what is recommended for their age", async () => {
  const { server, one } = await twoLibraries();
  const titles = (works: { title: string }[]) => works.map(({ title }) => title);
  const seven = await server.addPerson("Lía", { role: "child", maxAge: 7 });
  expect(titles(await seven.get("/works"))).toEqual(["Uno"]);
  const six = await server.addPerson("Noa", { role: "child", maxAge: 6 });
  expect(await six.get("/works")).toEqual([]);
  expect((await six.request("GET", `/works/${one.id}`)).status).toBe(404);
  expect((await seven.request("POST", "/imports")).body).toEqual({ error: "account.forbidden" });
});

test("whoever only reads does not write, and whoever edits does it in their libraries", async () => {
  const { server, one, two, other, reader, editor } = await twoLibraries();
  expect((await reader.request("DELETE", `/works/${one.id}`)).body).toEqual({ error: "account.forbidden" });
  const input = { title: "Nueva", language: "es", kind: "novel", authors: [] };
  expect((await reader.request("POST", "/works", input)).status).toBe(403);
  expect((await reader.request("GET", "/creations")).status).toBe(403);
  expect((await editor.request("DELETE", `/works/${one.id}`)).status).toBe(404);
  expect((await editor.request("GET", "/folders")).status).toBe(403);

  // Without saying where, it goes to the one they have.
  const { body: made } = await editor.request("POST", "/works", input);
  await server.request("POST", "/works", input);
  expect((await editor.get("/creations")).map(({ id }: { id: string }) => id)).toEqual([made.id]);
  expect((await editor.request("POST", "/works", { ...input, libraryId: "main" })).status).toBe(404);
  expect((await editor.request("PUT", `/works/${made.id}/library`, { libraryId: "main" })).status).toBe(404);
  expect(await editor.get("/libraries")).toEqual([{ id: other, name: "Otra" }]);

  await server.request("DELETE", `/works/${one.id}`);
  await editor.request("DELETE", `/works/${two.id}`);
  const trash = await editor.get("/trash");
  expect(trash.map(({ id }: { id: string }) => id)).toEqual([two.id]);
  expect((await editor.request("POST", `/trash/work/${one.id}/restore`)).status).toBe(404);
  expect((await reader.request("GET", `/assets/${one.coverAssetId}`)).status).toBe(404);
  await editor.request("DELETE", "/trash");
  expect((await server.get("/trash")).map(({ id }: { id: string }) => id)).toEqual([one.id]);
});

test("libraries: only an empty one is deleted, and never the first", async () => {
  const { server, two, other, reader } = await twoLibraries();
  expect(await server.get("/admin/libraries")).toMatchObject([
    { id: "main", name: "", works: 1, people: [reader.userId] },
    { id: other, name: "Otra", works: 1 },
  ]);
  const used = await server.request("DELETE", `/admin/libraries/${other}`);
  expect(used).toEqual({ status: 409, body: { error: "library.notEmpty" } });
  await server.request("PUT", `/works/${two.id}/library`, { libraryId: "main" });
  expect((await server.request("DELETE", `/admin/libraries/${other}`)).status).toBe(204);
  expect((await server.request("DELETE", "/admin/libraries/main")).status).toBe(409);
  expect((await server.request("PATCH", "/admin/libraries/main", { name: "Casa" })).status).toBe(204);
  await server.request("PUT", "/admin/libraries/main/people", { people: [] });
  expect(await reader.get("/works")).toEqual([]);
  expect((await server.get("/libraries"))[0].name).toBe("Casa");
});

test("what is imported goes to a library of whoever imports it", async () => {
  const { server, one, editor, other } = await twoLibraries();
  const { body: made } = await editor.request("POST", "/imports");
  const sent = await editor.inject({
    method: "POST",
    url: `/api/imports/${made.id}/files?name=Tres.md`,
    headers: { "content-type": "application/octet-stream" },
    payload: "# Capítulo\n\nUn texto.",
  });
  expect(sent.statusCode).toBe(204);
  await editor.request("POST", `/imports/${made.id}/read`);
  const until = (state: string) =>
    expect.poll(async () => (await editor.get(`/imports/${made.id}`)).state, { timeout: 15_000 }).toBe(state);
  await until("ready");
  expect((await server.request("GET", `/imports/${made.id}`)).status).toBe(404);
  const replace = { type: "each", units: [{ unit: 0, replace: one.id }] };
  expect((await editor.request("POST", `/imports/${made.id}/finish`, replace)).status).toBe(404);
  const plan = { type: "each", units: [{ unit: 0 }] };
  expect((await editor.request("POST", `/imports/${made.id}/finish`, plan)).status).toBe(204);
  await until("done");
  const [{ id }] = (await editor.get(`/imports/${made.id}`)).works;
  expect((await editor.get(`/works/${id}`)).libraryId).toBe(other);
});

test("a folder goes to the library that was chosen for it, with its new works", async () => {
  const { server, other, editor } = await twoLibraries();
  const shelf = await temporaryFolder();
  const sample = await sampleWork();
  await writeWork(join(shelf, "a"), { ...sample, "work.yaml": 'title: "A"\n' });
  await server.request("POST", "/folders/link", { path: shelf, libraryId: other });
  await writeWork(join(shelf, "b"), { ...sample, "work.yaml": 'title: "B"\n' });
  await server.request("POST", "/library/refresh");
  const titles = (await editor.get("/works")).map(({ title }: { title: string }) => title);
  expect(titles).toEqual(expect.arrayContaining(["A", "B"]));
});

test("where a work is in the server is only for whoever looks after it", async () => {
  const { server, one, reader } = await twoLibraries();
  expect((await server.get(`/works/${one.id}`)).folder).toMatch(/one$/);
  expect((await reader.get(`/works/${one.id}`)).folder).toBeNull();
});
