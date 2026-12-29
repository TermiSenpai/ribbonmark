import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { NewReadingApp, WorkSummary } from "@app/api-contract";
import { openArchive } from "@app/importers";
import sharp from "sharp";
import { expect, test } from "vitest";
import { sampleWork, startServer, temporaryFolder, writeWork } from "./helpers.ts";

async function open(files = {}) {
  const folder = await temporaryFolder();
  await writeWork(folder, { ...(await sampleWork()), ...files });
  const server = await startServer({ linkedFolders: [folder] });
  const { body } = await server.request("POST", "/me/reading-apps", { name: "Mi lector" });
  return { server, app: body as NewReadingApp };
}
type Server = Awaited<ReturnType<typeof open>>["server"];
const ask = (server: Server, url: string, name: string, key: string, headers = {}) =>
  server.app.inject({
    url,
    headers: {
      cookie: "",
      authorization: `Basic ${Buffer.from(`${name}:${key}`).toString("base64")}`,
      ...headers,
    },
  });

test("another program reads the library with the name and a key of its own", async () => {
  const { server, app } = await open();
  expect(app.key).toMatch(/^(?:[a-z2-9]{4}-){4}[a-z2-9]{4}$/);
  const get = (url: string, headers = {}) => ask(server, url, "inés", app.key.toUpperCase(), headers);

  const root = await get("/opds");
  expect([root.statusCode, root.headers["content-type"]]).toEqual([
    200,
    "application/atom+xml;profile=opds-catalog;kind=navigation",
  ]);
  expect(root.body).toContain("<title>Lo último añadido</title>");
  expect((await get("/opds", { "accept-language": "en-GB,en;q=0.9" })).body).toContain("Recently added");

  const all = (await get("/opds/all")).body;
  expect(all).toContain("<title>La sal</title>");
  expect(all).toContain("<author><name>Inés</name></author>");
  const [work] = (await server.get("/works")) as WorkSummary[];
  const epub = await get(`/opds/works/${work!.id}/epub`);
  expect(epub.headers).toMatchObject({
    "content-type": "application/epub+zip",
    "content-disposition": "attachment; filename=\"la sal.epub\"; filename*=UTF-8''La%20sal.epub",
  });
  const path = join(await temporaryFolder(), "book.epub");
  await writeFile(path, epub.rawPayload);
  const book = await openArchive(path);
  expect(book.has("META-INF/container.xml")).toBe(true);
  book.close();
  const cover = await get(`/opds/works/${work!.id}/thumbnail`);
  expect((await sharp(cover.rawPayload).metadata()).format).toBe("jpeg");

  expect((await get("/opds/search?q=ines%20SAL")).body).toContain("<title>La sal</title>");
  expect((await get("/opds/search?q=nada")).body).not.toContain("<entry>");
  expect((await get("/opds/search.xml")).body).toContain("/opds/search?q={searchTerms}");
  expect((await get("/opds/reading")).body).not.toContain("<entry>");
  expect((await get("/opds/other")).statusCode).toBe(404);
  expect(await server.get("/me/reading-apps")).toMatchObject([
    { name: "Mi lector", lastUsedAt: expect.any(String) },
  ]);
});

test("nobody comes in without it, nor with the password, nor once it is taken away", async () => {
  const { server, app } = await open();
  const without = await server.app.inject({ url: "/opds", headers: { cookie: "" } });
  expect(without.statusCode).toBe(401);
  expect(without.headers["www-authenticate"]).toMatch(/^Basic realm=/);
  // Neither with the session of the browser: it is another door.
  expect((await server.app.inject({ url: "/opds" })).statusCode).toBe(401);
  expect((await ask(server, "/opds", "Inés", "una clave larga")).statusCode).toBe(401);
  expect((await ask(server, "/opds", "Otra", app.key)).statusCode).toBe(401);
  // The key is only for reading by this door.
  expect((await ask(server, "/api/works", "Inés", app.key)).statusCode).toBe(401);

  await server.addPerson("Leo").then(async (leo) => {
    expect(await leo.get("/me/reading-apps")).toEqual([]);
    expect((await leo.request("DELETE", `/me/reading-apps/${app.id}`)).status).toBe(404);
  });
  expect((await ask(server, "/opds", "Inés", app.key)).statusCode).toBe(200);
  await server.request("DELETE", `/me/reading-apps/${app.id}`);
  expect((await ask(server, "/opds", "Inés", app.key)).statusCode).toBe(401);
  for (let time = 0; time < 6; time++) await ask(server, "/opds", "Inés", "wrong");
  expect((await ask(server, "/opds", "Inés", "wrong")).statusCode).toBe(429);
});

test("each one sees only what they can see", async () => {
  const { server } = await open();
  const [work] = (await server.get("/works")) as WorkSummary[];
  const { body: library } = await server.request("POST", "/admin/libraries", { name: "Otra" });
  const leo = await server.addPerson("Leo", { libraryIds: [library.id] });
  const { key } = (await leo.request("POST", "/me/reading-apps", { name: "Tableta" })).body as NewReadingApp;
  const get = (url: string) => ask(server, url, "Leo", key);
  expect((await get("/opds/all")).body).not.toContain("<entry>");
  for (const what of ["epub", "cbz", "cover", "thumbnail"]) {
    expect((await get(`/opds/works/${work!.id}/${what}`)).statusCode, what).toBe(404);
  }
});

test("a title with letters of XML does not break the list", async () => {
  const { server, app } = await open({ "work.yaml": `title: 'Sal & "luz" <1>'` });
  expect((await ask(server, "/opds/all", "Inés", app.key)).body).toContain(
    "<title>Sal &amp; &quot;luz&quot; &lt;1&gt;</title>",
  );
});
