import { join } from "node:path";
import { expect, test } from "vitest";
import { sampleWork, startServer, temporaryFolder, writeWork } from "./helpers.ts";

test("a folder is shown before adding it", async () => {
  const folder = await temporaryFolder();
  await writeWork(folder, { ...(await sampleWork()), "03-roto.md": "Sin título\n\n![](media/nada.png)" });
  const { request, get } = await startServer();
  const { status, body } = await request("POST", "/folders/preview", { path: folder });
  expect(status).toBe(200);
  expect(body).toMatchObject({
    type: "work",
    title: "La sal",
    authors: ["Inés"],
    chapters: 3,
    linked: false,
  });
  expect(body.words).toBeGreaterThan(20);
  expect(body.warnings.map((warning: { code: string }) => warning.code)).toContain("media.notFound");
  expect(await get("/works")).toEqual([]);

  const added = await request("POST", "/folders/link", { path: folder });
  expect(added.body).toMatchObject({ workIds: [expect.any(String)] });
  expect(await get("/works")).toHaveLength(1);
  expect((await request("POST", "/folders/preview", { path: folder })).body.linked).toBe(true);
  expect((await request("POST", "/folders/link", { path: folder })).body).toEqual({
    error: "folder.alreadyLinked",
  });
});

test("folders that cannot be added say why", async () => {
  const empty = await temporaryFolder();
  const { request } = await startServer();
  const preview = (path: string) => request("POST", "/folders/preview", { path });
  expect(await preview(join(empty, "nope"))).toEqual({ status: 404, body: { error: "folder.notFound" } });
  expect(await preview("relative")).toEqual({ status: 404, body: { error: "folder.notFound" } });
  expect(await preview(empty)).toEqual({ status: 422, body: { error: "folder.noChapters" } });
});

test("a folder full of works is watched, and the new ones come in by themselves", async () => {
  const shelf = await temporaryFolder();
  await writeWork(join(shelf, "uno"), { "01.md": "# Uno\n\nTexto." });
  await writeWork(join(shelf, "dos"), { "01.md": "# Uno\n\nTexto." });
  await writeWork(join(shelf, "notas"), { "ideas.md": "Nada." });
  const { request, get } = await startServer();
  const { body } = await request("POST", "/folders/preview", { path: shelf });
  expect(body).toMatchObject({ type: "shelf", works: [{ title: "dos", chapters: 1 }, { title: "uno" }] });
  expect((await request("POST", "/folders/link", { path: shelf })).body.workIds).toHaveLength(2);

  await writeWork(join(shelf, "tres"), { "01.md": "# Uno\n\nTexto." });
  expect((await request("POST", "/library/refresh")).body).toEqual({ changed: true });
  expect(await get("/works")).toHaveLength(3);
  const [watched] = await get("/folders");
  expect(watched).toMatchObject({ path: shelf, works: 3, available: true, title: null });

  // The one of a single work is another way of adding, and it is also in the list.
  const alone = join(await temporaryFolder(), "suelta");
  await writeWork(alone, { "01.md": "# Uno\n\nTexto." });
  const { workIds } = (await request("POST", "/folders/link", { path: alone })).body;
  const expected = { id: workIds[0], path: alone, libraryId: "main", title: "suelta", works: 1 };
  expect(await get("/folders")).toContainEqual({ ...expected, available: true });
  await request("DELETE", `/works/${workIds[0]}`);
  await request("DELETE", "/trash");
  expect(await get("/folders")).toHaveLength(1);

  // One that was removed on purpose stays out.
  const [work] = await get("/works");
  await request("DELETE", `/works/${work.id}`);
  await request("DELETE", "/trash");
  await request("POST", "/library/refresh");
  expect(await get("/works")).toHaveLength(2);

  expect((await request("DELETE", `/folders/${watched.id}`)).status).toBe(204);
  // They stay, each one with its own folder.
  expect((await get("/folders")).map(({ title }: { title: string }) => title)).toEqual(["tres", "uno"]);
  expect(await get("/works")).toHaveLength(2);
});

test("folders are chosen by walking through them", async () => {
  const root = await temporaryFolder();
  await writeWork(join(root, "obra"), { "01.md": "# Uno", "02.md": "# Dos" });
  await writeWork(root, { "suelto.txt": "x", ".oculta/x.md": "x" });
  const { get } = await startServer();
  const list = await get(`/folders/browse?path=${encodeURIComponent(root)}`);
  expect(list).toMatchObject({
    path: root,
    parent: join(root, ".."),
    folders: [{ name: "obra", path: join(root, "obra"), chapters: 2 }],
  });
  const top = await get("/folders/browse");
  expect(top.path).toBeNull();
  expect(top.folders.length).toBeGreaterThan(0);
});
