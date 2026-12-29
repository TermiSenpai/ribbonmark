import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Extension, ExtensionPreview, ExtensionRepository } from "@app/api-contract";
import { describe, expect, test } from "vitest";
import { extensionFile, sha256Of, site } from "./extension-files.ts";
import { startServer, temporaryFolder } from "./helpers.ts";

type Server = Awaited<ReturnType<typeof startServer>>;

const settings = [
  { type: "address", key: "url", label: "Dirección", required: true },
  { type: "password", key: "key", label: "Clave" },
  { type: "choice", key: "order", label: "Orden", options: [{ value: "new", label: "Lo nuevo" }] },
  { type: "switch", key: "covers", label: "Portadas" },
];

async function install({ request }: Server, code: string) {
  const source = { type: "file", code };
  const { body: preview } = await request("POST", "/admin/extensions/preview", source);
  return request("POST", "/admin/extensions", { source, sha256: preview.sha256 });
}
const listed = async ({ get }: Server): Promise<Extension[]> => get("/admin/extensions");

describe("extensions of the server", { timeout: 20_000 }, () => {
  test("one is seen before it is installed, and it arrives off", async () => {
    const server = await startServer();
    const code = extensionFile({ hosts: ["poems.example.org"], settings } as object);
    const preview = await server.request("POST", "/admin/extensions/preview", { type: "file", code });
    expect(preview.body).toEqual({
      id: "org.example.poems",
      name: "Poemas",
      version: "1.0.0",
      description: "Unos poemas.",
      hosts: ["poems.example.org"],
      sha256: sha256Of(code),
      replaces: null,
      newHosts: ["poems.example.org"],
      asksForAddress: true,
    } satisfies ExtensionPreview);
    expect(await listed(server)).toEqual([]);

    const source = { type: "file", code };
    const other = await server.request("POST", "/admin/extensions", { source, sha256: "another" });
    expect(other).toMatchObject({ status: 409, body: { error: "extension.changed" } });
    expect((await install(server, code)).status).toBe(200);
    expect(await listed(server)).toMatchObject([
      { origin: "file", enabled: false, isComplete: false, canFollow: false, update: null, followed: 0 },
    ]);
  });

  test("what is not an extension is not installed", async () => {
    const server = await startServer();
    for (const code of [
      "nothing",
      extensionFile({ id: "wrong" }),
      extensionFile({}, "export const other = 1;"),
    ]) {
      const answer = await server.request("POST", "/admin/extensions/preview", { type: "file", code });
      expect(answer).toMatchObject({ status: 400, body: { error: "extension.invalid" } });
    }
  });

  test("its settings are checked, and its password never goes out", async () => {
    const server = await startServer();
    await install(server, extensionFile({ settings } as object));
    const change = (body: object) => server.request("PATCH", "/admin/extensions/org.example.poems", body);
    for (const wrong of [
      { url: "ftp://example.org" },
      { url: "https://a:b@example.org" },
      { order: "old" },
      { covers: "yes" },
      { other: "1" },
    ]) {
      expect(await change({ settings: wrong }), JSON.stringify(wrong)).toMatchObject({ status: 400 });
    }
    const values = { url: " casa.example.org/opds ", key: "secreta", order: "new", covers: true };
    expect((await change({ enabled: true, checkEvery: 360, settings: values })).status).toBe(204);
    const [extension] = await listed(server);
    expect(extension).toMatchObject({ enabled: true, isComplete: true, checkEvery: 360 });
    expect(extension!.settings.map(({ value, isSet }) => [value, isSet])).toEqual([
      ["https://casa.example.org/opds", true],
      [null, true],
      ["new", true],
      [true, true],
    ]);
    expect(JSON.stringify(extension)).not.toContain("secreta");
    // What is not said stays, and what is null goes away.
    await change({ settings: { key: null } });
    expect((await listed(server))[0]!.settings.map(({ isSet }) => isSet)).toEqual([true, false, true, true]);
  });

  test("a new version keeps its settings, and says which places are new", async () => {
    const server = await startServer();
    await install(server, extensionFile({ hosts: ["a.example.org"], settings } as object));
    await server.request("PATCH", "/admin/extensions/org.example.poems", {
      enabled: true,
      settings: { url: "https://casa.example.org" },
    });
    const next = extensionFile({
      version: "1.1.0",
      hosts: ["a.example.org", "b.example.org"],
      settings,
    } as object);
    const preview = await server.request("POST", "/admin/extensions/preview", { type: "file", code: next });
    expect(preview.body).toMatchObject({ replaces: "1.0.0", newHosts: ["b.example.org"] });
    await install(server, next);
    expect(await listed(server)).toMatchObject([{ version: "1.1.0", enabled: true, isComplete: true }]);
    expect((await server.get("/admin/events")).map(({ code }: { code: string }) => code)).toEqual(
      expect.arrayContaining(["extension.installed", "extension.updated"]),
    );
    expect((await server.request("DELETE", "/admin/extensions/org.example.poems")).status).toBe(204);
    expect(await listed(server)).toEqual([]);
  });

  test("a repository says what it has, and what it gives has to be what it said", async () => {
    const server = await startServer();
    const code = extensionFile();
    const entry = {
      id: "org.example.poems",
      name: "Poemas",
      version: "1.0.0",
      description: "Unos poemas.",
      url: "poems.js",
      sha256: sha256Of(code),
    };
    const pages: Record<string, string> = { "/list/poems.js": code };
    const publish = (changes: object) => {
      pages["/list/index.json"] = JSON.stringify({
        name: "De prueba",
        extensions: [{ ...entry, ...changes }],
      });
    };
    publish({});
    const place = await site(pages);
    const added = await server.request("POST", "/admin/repositories", {
      url: `${place.url}/list/index.json`,
    });
    expect(added.status).toBe(200);
    const repositoryId = added.body.id as string;
    const repositories = async (): Promise<ExtensionRepository[]> => server.get("/admin/repositories");
    expect(await repositories()).toMatchObject([
      { name: "De prueba", error: null, extensions: [{ id: entry.id, installed: null }] },
    ]);

    const source = { type: "repository", repositoryId, extensionId: entry.id };
    const { body: preview } = await server.request("POST", "/admin/extensions/preview", source);
    await server.request("POST", "/admin/extensions", { source, sha256: preview.sha256 });
    expect(await listed(server)).toMatchObject([
      { origin: "repository", repository: "De prueba", update: null },
    ]);

    // A new version, whose file is not the one that the list says.
    publish({ version: "2.0.0" });
    await server.request("POST", `/admin/repositories/${repositoryId}/refresh`);
    expect(await listed(server)).toMatchObject([{ version: "1.0.0", update: "2.0.0" }]);
    const changed = await server.request("POST", "/admin/extensions/preview", source);
    expect(changed.body).toEqual({ error: "extension.changed" });

    delete pages["/list/index.json"];
    await server.request("POST", `/admin/repositories/${repositoryId}/refresh`);
    expect(await repositories()).toMatchObject([{ error: "extension.unreachable", name: "De prueba" }]);
    await server.request("DELETE", `/admin/repositories/${repositoryId}`);
    expect(await listed(server)).toMatchObject([{ repository: null, update: null }]);
    const wrong = await server.request("POST", "/admin/repositories", { url: `${place.url}/list/poems.js` });
    expect(wrong.body).toEqual({ error: "extension.invalid" });
  });

  test("the ones of the app are always there, off, and nobody takes their place", async () => {
    const officialExtensions = await temporaryFolder();
    const dataDir = await temporaryFolder();
    await writeFile(join(officialExtensions, "poems.js"), extensionFile());
    const server = await startServer({ officialExtensions, dataDir });
    expect(await listed(server)).toMatchObject([{ origin: "official", enabled: false }]);
    await server.request("PATCH", "/admin/extensions/org.example.poems", { enabled: true });
    expect((await install(server, extensionFile({ version: "9.0.0" }))).status).toBe(400);
    expect((await server.request("DELETE", "/admin/extensions/org.example.poems")).status).toBe(400);
    await server.close();

    await writeFile(join(officialExtensions, "poems.js"), extensionFile({ version: "1.0.1" }));
    const again = await startServer({ officialExtensions, dataDir, account: null });
    expect(await listed(again)).toMatchObject([{ version: "1.0.1", enabled: true }]);
  });

  test("only for whoever administers", async () => {
    const server = await startServer();
    const editor = await server.addPerson("Leo", { role: "editor" });
    for (const [method, url] of [
      ["GET", "/admin/extensions"],
      ["POST", "/admin/extensions/preview"],
      ["GET", "/admin/repositories"],
    ] as const) {
      expect((await editor.request(method, url, method === "POST" ? {} : undefined)).status).toBe(403);
    }
  });
});
