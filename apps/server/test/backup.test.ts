import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { keptBackups, listBackups, makeBackup, restoreBackup } from "../src/backup.ts";
import { picture, startServer, temporaryFolder } from "./helpers.ts";

const text = (value: string) => ({
  version: 1,
  blocks: [{ id: "b", type: "paragraph", content: [{ type: "text", text: value }] }],
  footnotes: [],
});

async function withText(value: string) {
  const server = await startServer();
  const { body: work } = await server.request("POST", "/works", {
    title: "Cuentos",
    language: "es",
    kind: "novel",
    authors: [],
  });
  const upload = await server.app.inject({
    method: "POST",
    url: `/api/works/${work.id}/assets`,
    headers: { "content-type": "application/octet-stream" },
    payload: await picture(30, 20),
  });
  await server.request("PUT", `/works/${work.id}/cover`, { assetId: upload.json().src });
  const write = async (next: string) => {
    const { version } = await server.get(`/chapters/${work.chapterId}/draft`);
    const body = { title: null, document: text(next), baseVersion: version };
    return server.request("PUT", `/chapters/${work.chapterId}/draft`, body);
  };
  await write(value);
  return { ...server, work, write, cover: upload.json().src as string };
}

test("a copy is restored for real, with its text and its pictures", async () => {
  const { dataDir, sqlite, store, close, work, write, cover } = await withText("Antes del desastre");
  const backups = join(dataDir, "backups");
  const day = new Date("2026-12-20T05:00:00Z");
  await makeBackup({ sqlite, media: store.root, folder: backups, now: day });
  await write("Después de la copia");
  await close();
  // The disaster: nothing is left but the copies.
  for (const name of await readdir(dataDir)) {
    if (name !== "backups") await rm(join(dataDir, name), { recursive: true });
  }
  await writeFile(join(dataDir, "app.db"), "not a database");

  const [copy] = await listBackups(backups);
  expect(copy).toMatchObject({ name: "2026-12-20", media: 1 });
  await restoreBackup({ dataDir, folder: backups, name: copy!.name });

  const again = await startServer({ dataDir });
  expect((await again.get(`/chapters/${work.chapterId}/draft`)).document).toEqual(text("Antes del desastre"));
  const image = await again.app.inject(`/api/assets/${cover}`);
  expect(image.statusCode).toBe(200);
  expect(image.rawPayload.subarray(1, 4).toString()).toBe("PNG");
  // What was there is put aside, not thrown away.
  const aside = (await readdir(backups)).find((name) => name.startsWith("before-restore-"));
  expect(await readFile(join(backups, aside!, "app.db"), "utf8")).toBe("not a database");
});

test("a damaged copy is not restored over good data", async () => {
  const { dataDir, sqlite, store, close } = await withText("Bien");
  const backups = join(dataDir, "backups");
  await makeBackup({ sqlite, media: store.root, folder: backups, now: new Date("2026-12-20T05:00:00Z") });
  await close();
  await writeFile(join(backups, "2026-12-20", "app.db"), "broken");
  await expect(restoreBackup({ dataDir, folder: backups, name: "2026-12-20" })).rejects.toThrow();
  const again = await startServer({ dataDir });
  expect(await again.get("/creations")).toHaveLength(1);
});

test("one copy for each day, and pictures that are already copied are not copied again", async () => {
  const { dataDir, sqlite, store } = await withText("Uno");
  const folder = join(await temporaryFolder(), "other-disk");
  const make = (date: string) => makeBackup({ sqlite, media: store.root, folder, now: new Date(date) });
  await make("2026-12-20T12:00:00");
  const first = (await listBackups(folder))[0]!.createdAt;
  expect((await make("2026-12-20T18:00:00")).name).toBe("2026-12-20");
  expect((await listBackups(folder))[0]!.createdAt.getTime()).toBeGreaterThanOrEqual(first.getTime());
  await make("2026-12-21T12:00:00");
  expect((await listBackups(folder)).map((copy) => copy.name)).toEqual(["2026-12-21", "2026-12-20"]);
  const files = await readdir(join(folder, "media"), { recursive: true, withFileTypes: true });
  expect(files.filter((file) => file.isFile())).toHaveLength(1);
  expect(await readdir(dataDir)).not.toContain("backups");
});

test("the copies of a week and one of each of the four before it are kept", () => {
  const days = Array.from({ length: 60 }, (_, index) =>
    new Date(Date.UTC(2026, 11, 28) - index * 86_400_000).toISOString().slice(0, 10),
  );
  const kept = keptBackups(days);
  expect(kept.slice(0, 7)).toEqual(days.slice(0, 7));
  expect(kept).toHaveLength(11);
  // The last one of each week.
  expect(kept.slice(7)).toEqual(["2026-12-20", "2026-12-13", "2026-12-06", "2026-11-29"]);
});

test("the server makes its copy by itself", async () => {
  const { dataDir, close } = await startServer({ backups: true });
  await expect.poll(() => listBackups(join(dataDir, "backups"))).toHaveLength(1);
  await close();
});
