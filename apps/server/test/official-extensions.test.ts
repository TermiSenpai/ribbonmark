import type { IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import type { CatalogEntries, CatalogWork, Extension, NewReadingApp, WorkDetail } from "@app/api-contract";
import { expect, test, vi } from "vitest";
import { site } from "./extension-files.ts";
import { sampleWork, startServer, temporaryFolder, writeWork } from "./helpers.ts";
import { finish, settled } from "./import-files.ts";
import { epub } from "./zip.ts";

vi.setConfig({ testTimeout: 40_000 });
const officialExtensions = fileURLToPath(new URL("../../../extensions", import.meta.url));

async function open(id: string, settings: Record<string, string>) {
  const server = await startServer({ officialExtensions });
  await server.request("PATCH", `/admin/extensions/${id}`, { enabled: true, settings });
  const entries = async (query = ""): Promise<CatalogEntries> =>
    server.get(`/catalogs/${id}/entries${query}`);
  const find = async (work: string): Promise<CatalogWork> =>
    server.get(`/catalogs/${id}/work?work=${encodeURIComponent(work)}`);
  const bring = async (work: string, file: number | null) => {
    const { body } = await server.request("POST", `/catalogs/${id}/works`, { work, file, follow: false });
    return vi.waitFor(
      async () => {
        const detail = await settled(server, body.id);
        expect(detail.state).not.toBe("fetching");
        return detail;
      },
      { timeout: 20_000 },
    );
  };
  return { server, entries, find, bring };
}

test("they are all there, off, and none asks for a place by itself", async () => {
  const server = await startServer({ officialExtensions });
  const list: Extension[] = await server.get("/admin/extensions");
  expect(list.map(({ id, enabled, hosts }) => [id, enabled, hosts]).sort()).toEqual([
    ["official.opds", false, []],
    ["official.template", false, []],
    ["official.webdav", false, []],
  ]);
});

test("they speak the language of whoever asks", async () => {
  const server = await startServer({ officialExtensions });
  const names = async (language: string) => {
    const headers = { "accept-language": language };
    const response = await server.inject({ method: "GET", url: "/api/admin/extensions", headers });
    return response.json<Extension[]>().map(({ name }) => name);
  };
  const spanish = ["Catálogo OPDS", "Poemas de muestra", "Carpeta WebDAV"];
  expect((await names("es-ES")).sort()).toEqual(spanish.sort());
  expect((await names("en")).sort()).toEqual(["OPDS catalog", "Sample poems", "WebDAV folder"]);
});

test("the library of another server of the app comes through its OPDS catalog", async () => {
  const folder = await temporaryFolder();
  await writeWork(folder, await sampleWork());
  const other = await startServer({ linkedFolders: [folder] });
  await other.app.listen({ host: "127.0.0.1", port: 0 });
  const { port } = other.app.server.address() as AddressInfo;
  const { key } = (await other.request("POST", "/me/reading-apps", { name: "Otra" })).body as NewReadingApp;

  const address = `http://127.0.0.1:${port}/opds`;
  const wrong = await open("official.opds", { address, user: "Inés", password: "no" });
  expect(await wrong.server.request("GET", "/catalogs/official.opds/entries")).toMatchObject({
    body: { error: "extension.noAccess" },
  });

  const { server, entries, find, bring } = await open("official.opds", {
    address,
    user: "Inés",
    password: key,
  });
  const root = await entries();
  expect(root.sections.map(({ title }) => title)).toEqual(["Lo último añadido", "Leyendo", "Todas"]);
  const { works } = await entries(`?path=${encodeURIComponent(root.sections[2]!.id)}`);
  expect(works).toMatchObject([{ title: "La sal", authors: ["Inés"], text: "EPUB" }]);
  const cover = await server.inject({
    url: `/api/catalogs/official.opds/picture?url=${encodeURIComponent(works[0]!.cover!)}`,
  });
  expect(cover.statusCode).toBe(200);
  expect((await entries("?text=sal")).works).toHaveLength(1);
  expect((await entries("?text=nada")).works).toHaveLength(0);
  expect(await find(works[0]!.id)).toMatchObject({
    synopsis: "Un faro.",
    language: "es",
    files: [{ name: "La sal.epub" }],
  });
  const detail = await bring(works[0]!.id, 0);
  expect(detail).toMatchObject({
    state: "ready",
    units: [{ format: "epub", hasCover: true, chapters: [{ title: "El faro" }, { title: "La sal" }] }],
  });
});

test("a catalog as others write them: pages, prefixes, and files that are not for here", async () => {
  const feed = (body: string) => `<?xml version="1.0"?><!DOCTYPE feed>
    <atom:feed xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/terms/">${body}</atom:feed>`;
  const entry = (title: string, links: string) =>
    `<atom:entry><atom:title>${title}</atom:title><atom:id>urn:${title}</atom:id>${links}
     <atom:content type="html">&lt;p&gt;Un &lt;b&gt;faro&lt;/b&gt;.&lt;/p&gt;</atom:content></atom:entry>`;
  const file = (type: string, rel = "http://opds-spec.org/acquisition") =>
    `<atom:link rel="${rel}" type="${type}" href="../files/a?x=1&amp;y=2" length="12"/>`;
  const place = await site({
    "/a/opds": feed(
      `<atom:link rel="search" type="application/atom+xml" href="find?q={searchTerms}&amp;n={count?}"/>
       <atom:link rel="next" href="opds?page=2"/>
       ${entry("Libro", file("application/epub+zip") + file("application/x-mobipocket-ebook"))}
       ${entry("De pago", file("application/epub+zip", "http://opds-spec.org/acquisition/buy"))}
       ${entry("Autores", '<atom:link rel="subsection" type="application/atom+xml" href="/authors"/>')}`,
    ),
    "/a/find": feed(entry("Encontrado", file("application/pdf"))),
  });
  const { entries, find } = await open("official.opds", { address: `${place.url}/a/opds` });
  const page = await entries();
  expect(page.next).toBe(`${place.url}/a/opds?page=2`);
  expect(page.sections).toEqual([{ id: `${place.url}/authors`, title: "Autores", text: "Un faro." }]);
  expect(page.works.map(({ title, text }) => [title, text])).toEqual([
    ["Libro", "EPUB"],
    ["De pago", ""],
  ]);
  expect(await find(page.works[0]!.id)).toMatchObject({
    synopsis: "Un faro.",
    files: [{ name: "Libro.epub", size: 12 }],
  });
  expect(await find(page.works[1]!.id)).toMatchObject({ files: [], chapters: [] });
  expect((await entries("?text=a%20b")).works).toMatchObject([{ title: "Encontrado", text: "PDF" }]);
  expect(place.asked).toContain("/a/find?q=a%20b&n=");
});

test("a WebDAV folder shows its folders and the files that can be read", async () => {
  const book = await epub({ title: "El faro", author: "Inés", chapters: [["Uno", "A."]] });
  const item = (href: string, props = "") =>
    `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${props}</d:prop></d:propstat></d:response>`;
  const folder = "<d:resourcetype><d:collection/></d:resourcetype>";
  const file = "<d:resourcetype/><d:getcontentlength>99</d:getcontentlength>";
  const answer = (body: string) => ({
    status: 207,
    body: `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${body}</d:multistatus>`,
  });
  const place = await site({});
  Object.assign(place.pages, {
    "/dav/libros/": answer(
      item("/dav/libros/", folder) +
        item("/dav/libros/tomo_10.epub", file) +
        item("/dav/libros/tomo_2.epub", file) +
        item("/dav/libros/.oculto.epub", file) +
        item("/dav/libros/foto.raw", file) +
        item("/dav/libros/M%C3%A1s/", folder),
    ),
    "/dav/libros/tomo_2.epub": ({ method }: IncomingMessage) =>
      method === "PROPFIND" ? answer(item("/dav/libros/tomo_2.epub", file)) : book,
  });
  const { entries, bring } = await open("official.webdav", { address: `${place.url}/dav/libros` });
  const { sections, works } = await entries();
  expect(sections).toEqual([{ id: `${place.url}/dav/libros/M%C3%A1s/`, title: "Más", text: "" }]);
  expect(works.map(({ title, text }) => [title, text])).toEqual([
    ["tomo 2", "EPUB"],
    ["tomo 10", "EPUB"],
  ]);
  expect(await bring(works[0]!.id, 0)).toMatchObject({ units: [{ work: { title: "El faro" } }] });
});

test("a page that is not a folder nor a catalog is not shown as an empty one", async () => {
  const place = await site({ "/": "<html><body>Hola</body></html>" });
  for (const id of ["official.webdav", "official.opds"]) {
    const { server } = await open(id, { address: place.url });
    expect(await server.request("GET", `/catalogs/${id}/entries`)).toMatchObject({
      body: { error: "extension.failed" },
    });
  }
});

test("the poems of the template come without connection, verse by verse", async () => {
  const { server, entries, find, bring } = await open("official.template", { order: "short" });
  const [work] = (await entries("?text=bécquer")).works;
  expect((await find(work!.id)).chapters).toHaveLength(5);
  const detail = await bring(work!.id, null);
  const { works } = await finish(server, detail.id, { type: "each", units: [{ unit: 0 }] });
  const brought: WorkDetail = await server.get(`/works/${works[0]!.id}`);
  expect(brought).toMatchObject({ title: "Rimas", language: "es", kind: "short-story", status: "completed" });
  expect(brought.chapters.map(({ title }) => title)[0]).toBe("Rima XXIII");
  const { document } = await server.get(`/chapters/${brought.chapters[0]!.id}`);
  expect(JSON.stringify(document)).toContain("Por una mirada, un mundo;");
  expect(document.blocks).toHaveLength(1);
});
