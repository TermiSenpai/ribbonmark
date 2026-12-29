import { mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { makeBackup, restoreBackup } from "../src/backup.ts";
import { isBackupDue } from "../src/maintenance.ts";
import { homeAddresses } from "../src/network.ts";
import { runServer } from "../src/running.ts";
import { PASSWORD, sampleWork, startServer, temporaryFolder, writeWork } from "./helpers.ts";

const newWork = { title: "Cuentos", language: "es", kind: "novel", authors: [] };

test("a summary of the server", async () => {
  const server = await startServer();
  await server.request("POST", "/works", newWork);
  const overview = await server.get("/admin/overview");
  expect(overview).toMatchObject({ works: 1, people: 1, lastBackupAt: null });
  expect(overview.disk.used).toBeGreaterThan(0);
  expect(overview.disk.free).toBeGreaterThan(0);
});

test("a copy is made from the app, downloaded whole and seen in the list", async () => {
  const server = await startServer();
  expect(await server.get("/admin/backups")).toEqual([]);
  expect((await server.request("POST", "/admin/tasks/backup")).status).toBe(204);
  const [copy] = await server.get("/admin/backups");
  expect(copy).toMatchObject({
    name: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    size: expect.any(Number),
  });
  expect((await server.get("/admin/tasks"))[1]).toMatchObject({ kind: "backup", state: "done" });
  expect((await server.get("/admin/overview")).lastBackupAt).toBe(copy.createdAt);

  const file = await server.inject(`/api/admin/backups/${copy.name}/file`);
  expect(file.headers["content-type"]).toBe("application/zip");
  const names = file.rawPayload.toString("latin1");
  expect(names).toContain(`${copy.name}/app.db`);
  expect(names).toContain(`${copy.name}/media.json`);
  expect((await server.request("GET", "/admin/backups/2001-01-01/file")).status).toBe(404);
  expect((await server.request("GET", "/admin/backups/..%2F..%2Fapp.db/file")).status).toBe(400);
});

test("a copy of the same day takes the place of the one there was", async () => {
  const server = await startServer();
  await server.request("POST", "/admin/tasks/backup");
  await server.request("POST", "/works", newWork);
  await server.request("POST", "/admin/tasks/backup");
  const [{ name }] = await server.get("/admin/backups");
  await server.close();
  const folder = join(server.dataDir, "backups");
  await restoreBackup({ dataDir: server.dataDir, folder, name });
  const again = await startServer({ dataDir: server.dataDir });
  expect(await again.get("/creations")).toHaveLength(1);
});

test("as many copies as were asked for are kept", async () => {
  const server = await startServer();
  const folder = await temporaryFolder();
  const { sqlite, store } = server;
  const keep = { daily: 2, weekly: 1 };
  for (const day of ["01", "02", "03", "17", "18", "19"]) {
    const now = new Date(`2026-12-${day}T12:00:00`);
    await makeBackup({ sqlite, media: store.root, folder, now, keep });
  }
  const names = (await readdir(folder)).filter((name) => name !== "media");
  expect(names).toEqual(["2026-12-03", "2026-12-18", "2026-12-19"]);
});

test("what the server does by itself is seen, and what failed can be tried again", async () => {
  const root = await temporaryFolder();
  await writeWork(join(root, "a"), await sampleWork());
  const server = await startServer({ linkedFolders: [join(root, "a")] });
  await rename(join(root, "a"), join(root, "b"));
  await server.request("POST", "/admin/tasks/folders");
  const folders = async () =>
    (await server.get("/admin/tasks")).find(({ kind }: { kind: string }) => kind === "folders");
  expect(await folders()).toMatchObject({ state: "failed", error: "folder.notFound" });
  const events = await server.get("/admin/events");
  expect(events[0]).toMatchObject({ code: "folder.failed", level: "warning", detail: join(root, "a") });

  await rename(join(root, "b"), join(root, "a"));
  await server.request("POST", "/admin/tasks/folders");
  expect(await folders()).toMatchObject({ state: "done", error: null, amount: 1 });
});

test("a copy that cannot be made is told, and does not stop the server", async () => {
  const folder = await temporaryFolder();
  await writeFile(join(folder, "taken"), "a file where the folder should be");
  const server = await startServer({ backupDir: join(folder, "taken") });
  await server.request("POST", "/admin/tasks/backup");
  const [, task] = await server.get("/admin/tasks");
  expect(task).toMatchObject({ kind: "backup", state: "failed", error: "server.unexpected" });
  expect((await server.get("/admin/events"))[0]).toMatchObject({ code: "backup.failed", level: "error" });
});

test("the copy is made at its hour, or as soon as there is a server", () => {
  const at = (text: string) => new Date(`2026-12-${text}`);
  expect(isBackupDue(null, at("20T10:00:00"), 4)).toBe(true);
  expect(isBackupDue(at("20T04:00:10"), at("20T23:59:00"), 4)).toBe(false);
  expect(isBackupDue(at("20T04:00:10"), at("21T03:59:00"), 4)).toBe(false);
  expect(isBackupDue(at("20T04:00:10"), at("21T04:00:00"), 4)).toBe(true);
  // The computer was off, and someone made one before its hour.
  expect(isBackupDue(at("18T04:00:00"), at("20T01:00:00"), 4)).toBe(true);
  expect(isBackupDue(at("20T21:00:00"), at("20T22:00:00"), 22)).toBe(true);
});

test("the server settings change one by one", async () => {
  const server = await startServer();
  const before = await server.get("/admin/settings");
  expect(before).toEqual({ backupHour: 4, dailyBackups: 7, weeklyBackups: 4, checkFoldersEvery: 60 });
  const { body } = await server.request("PATCH", "/admin/settings", { backupHour: 22 });
  expect(body).toEqual({ ...before, backupHour: 22 });
  expect((await server.request("PATCH", "/admin/settings", { backupHour: 24 })).status).toBe(400);
  expect(await server.get("/admin/settings")).toEqual(body);
});

test("the log says who came in, and is downloaded as text", async () => {
  const server = await startServer();
  const attempt = (password: string) =>
    server.as(null).request("POST", "/session", { name: "Inés", password });
  await attempt("no");
  await attempt(PASSWORD);
  expect(await server.get("/admin/events")).toMatchObject([
    { code: "account.signedIn", level: "info", detail: "Inés" },
    { code: "account.refused", level: "warning", detail: "127.0.0.1" },
    { code: "server.started" },
  ]);
  const file = await server.inject("/api/admin/events/file");
  expect(file.headers["content-type"]).toContain("text/plain");
  expect(file.body).toMatch(/^\S+Z info {4}server\.started\n\S+Z warning account\.refused 127\.0\.0\.1\n/);
});

test("only the addresses of a house", () => {
  const card = (address: string, internal = false) => ({ address, internal, family: "IPv4" as const });
  const found = homeAddresses({
    lo: [card("127.0.0.1", true)],
    "vEthernet (WSL)": [card("172.29.0.1")],
    wan: [card("203.0.113.4"), card("100.101.1.2"), card("169.254.3.3")],
    eth: [card("10.0.0.7"), { address: "fe80::1", internal: false, family: "IPv6" }],
    wifi: [card("192.168.1.5")],
  });
  expect(found).toEqual(["192.168.1.5", "10.0.0.7"]);
});

/** A whole server, that listens. In the house there is only this computer, with another address. */
async function running(options: { host?: string } = {}) {
  const dataDir = await temporaryFolder();
  const server = await runServer({
    dataDir,
    linkedFolders: [],
    port: 0,
    addresses: () => ["127.0.0.2"],
    account: { name: "Inés", password: PASSWORD },
    ...options,
  });
  onTestFinished(() => server.close());
  const url = `http://127.0.0.1:${server.port}/api`;
  const headers = { "content-type": "application/json" };
  const body = JSON.stringify({ name: "Inés", password: PASSWORD });
  const signIn = () => fetch(`${url}/session`, { method: "POST", headers, body });
  const cookie = (await signIn()).headers.get("set-cookie")!.split(";")[0]!;
  const send = (method: string, path: string, body?: object) =>
    fetch(url + path, {
      method,
      headers: { cookie, ...(body && headers) },
      ...(body && { body: JSON.stringify(body) }),
    });
  return { server, dataDir, send, signIn };
}

const answers = (host: string, port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = connect({ host, port }, () => resolve(true)).on("error", () => resolve(false));
    socket.on("connect", () => socket.destroy());
  });

// Other systems only give the first loopback address.
test.runIf(process.platform !== "darwin")("other devices come in only when it is open", async () => {
  const { server, send } = await running();
  const network = async () => (await send("GET", "/admin/network")).json();
  expect(await network()).toEqual({
    open: false,
    fixed: false,
    addresses: [`http://127.0.0.2:${server.port}`],
  });
  expect(await answers("127.0.0.2", server.port)).toBe(false);

  expect((await send("PUT", "/admin/network", { open: true })).status).toBe(200);
  expect(await network()).toMatchObject({ open: true });
  const health = await fetch(`http://127.0.0.2:${server.port}/api/health`);
  expect(await health.json()).toEqual({ status: "ok" });

  await send("PUT", "/admin/network", { open: false });
  expect(await answers("127.0.0.2", server.port)).toBe(false);
  expect(await answers("127.0.0.1", server.port)).toBe(true);
});

test("a server told where to listen does not change it", async () => {
  const { send } = await running({ host: "127.0.0.1" });
  expect(await (await send("GET", "/admin/network")).json()).toMatchObject({ open: false, fixed: true });
  expect((await send("PUT", "/admin/network", { open: true })).status).toBe(400);
});

test("the server goes back to a copy by itself, in the same place", async () => {
  const { server, dataDir, send, signIn } = await running();
  await send("POST", "/admin/tasks/backup");
  const [{ name }] = (await (await send("GET", "/admin/backups")).json()) as [{ name: string }];
  await send("POST", "/works", newWork);
  expect((await send("POST", "/admin/backups/2001-01-01/restore")).status).toBe(404);
  expect((await send("POST", `/admin/backups/${name}/restore`)).status).toBe(204);
  await expect
    .poll(() =>
      send("GET", "/creations").then(
        (r) => r.json(),
        () => null,
      ),
    )
    .toEqual([]);
  expect((await signIn()).status).toBe(200);
  const events = await (await send("GET", "/admin/events")).json();
  expect(events).toContainEqual(expect.objectContaining({ code: "backup.restored", detail: name }));
  expect(await readdir(join(dataDir, "backups"))).toContainEqual(expect.stringContaining("before-restore"));
  expect(server.port).toBeGreaterThan(0);
});

test("a copy that is damaged leaves everything as it was", async () => {
  const { dataDir, send } = await running();
  await send("POST", "/works", newWork);
  const folder = join(dataDir, "backups", "2026-01-01");
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "app.db"), "not a database");
  await send("POST", "/admin/backups/2026-01-01/restore");
  await expect
    .poll(() =>
      send("GET", "/admin/events").then(
        (r) => r.json(),
        () => [],
      ),
    )
    .toContainEqual(expect.objectContaining({ code: "backup.failed" }));
  expect(await (await send("GET", "/creations")).json()).toHaveLength(1);
  await rm(folder, { recursive: true });
});
