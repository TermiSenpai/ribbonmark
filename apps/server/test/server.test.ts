import { cp, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { startServer, temporaryFolder, writeWork } from "./helpers.ts";

test("health", async () => {
  const { get } = await startServer();
  expect(await get("/health")).toEqual({ status: "ok" });
});

test("errors are codes", async () => {
  const { request } = await startServer();
  expect(await request("GET", "/works/nope")).toEqual({ status: 404, body: { error: "notFound" } });
  expect(await request("GET", "/nope")).toEqual({ status: 404, body: { error: "notFound" } });
  expect((await request("GET", "/assets/..%2F..%2Fapp.db")).status).toBe(404);
});

test("another site cannot use the server from the browser", async () => {
  const { app } = await startServer();
  const post = (headers: Record<string, string>) =>
    app.inject({ method: "POST", url: "/api/library/refresh", headers }).then((r) => r.statusCode);
  const host = "192.168.1.5:4300";
  expect(await post({ host, origin: `http://${host}` })).toBe(200);
  expect(await post({ host, origin: `https://${host}`, "sec-fetch-site": "same-origin" })).toBe(200);
  expect(await post({ host })).toBe(200);
  expect(await post({ host, origin: "https://evil.example" })).toBe(403);
  expect(await post({ host, origin: "http://192.168.1.5:9999" })).toBe(403);
  expect(await post({ host, origin: "null" })).toBe(403);
  expect(await post({ host, "sec-fetch-site": "cross-site" })).toBe(403);
  expect(await post({ host, "sec-fetch-site": "same-site" })).toBe(403);
});

test("a file of the app that the build left compressed is sent as it is", async () => {
  const webDir = await temporaryFolder();
  await writeWork(webDir, {
    "index.html": "",
    "assets/a-1.js": "long",
    "assets/a-1.js.gz": "short",
    "assets/b-1.js": "alone",
  });
  const { app } = await startServer({ webDir });
  const ask = (url: string) => app.inject({ url, headers: { "accept-encoding": "gzip" } });
  const compressed = await ask("/assets/a-1.js");
  expect(compressed.body).toBe("short");
  expect(compressed.headers["content-encoding"]).toBe("gzip");
  expect(compressed.headers["content-type"]).toContain("javascript");
  expect((await ask("/assets/b-1.js")).body).toBe("alone");
  expect((await app.inject("/assets/a-1.js")).body).toBe("long");
});

test("serves the web app, and its routes when the page is reloaded", async () => {
  const webDir = await temporaryFolder();
  await writeWork(webDir, { "index.html": "<title>app</title>", "assets/a-1234.js": "1", "mode.js": "2" });
  const { app } = await startServer({ webDir });
  for (const url of ["/", "/works/abc/read/def"]) {
    const page = await app.inject(url);
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain("app");
    expect(page.headers["cache-control"]).toBe("no-cache");
    expect(page.headers["content-security-policy"]).toContain("default-src 'self'");
  }
  expect((await app.inject("/assets/a-1234.js")).headers["cache-control"]).toContain("immutable");
  expect((await app.inject("/assets/missing.js")).statusCode).toBe(404);
  const script = await app.inject("/mode.js");
  expect(script.body).toBe("2");
  expect(script.headers["content-type"]).toContain("javascript");
  expect((await app.inject("/missing.js")).statusCode).toBe(404);
});

test("nothing is copied when there is nothing to migrate", async () => {
  const { dataDir, close } = await startServer();
  await close();
  await (await startServer({ dataDir })).close();
  expect(await readdir(join(dataDir, "backups")).catch(() => [])).toEqual([]);
});

test("the data is copied before it is migrated", async () => {
  const migrationsFolder = await temporaryFolder();
  await cp(new URL("../migrations", import.meta.url), migrationsFolder, { recursive: true });
  const { dataDir, close } = await startServer({ migrationsFolder });
  await close();

  const journalFile = join(migrationsFolder, "meta/_journal.json");
  const journal = JSON.parse(await readFile(journalFile, "utf8"));
  const last = journal.entries.at(-1);
  journal.entries.push({ ...last, idx: last.idx + 1, when: last.when + 1000, tag: "9999_next" });
  await writeWork(migrationsFolder, {
    "9999_next.sql": "ALTER TABLE works ADD extra text;",
    "meta/_journal.json": JSON.stringify(journal),
  });
  await (await startServer({ dataDir, migrationsFolder })).close();
  expect(await readdir(join(dataDir, "backups"))).toHaveLength(1);
});
