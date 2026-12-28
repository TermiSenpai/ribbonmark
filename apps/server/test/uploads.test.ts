import { readdir, stat, utimes } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { collectGarbage } from "../src/maintenance.ts";
import { picture, startServer } from "./helpers.ts";

async function withWork(options = {}) {
  const server = await startServer(options);
  const { body: work } = await server.request("POST", "/works", {
    title: "Cuentos",
    language: "es",
    kind: "novel",
    authors: [],
  });
  const upload = async (payload: Buffer) => {
    const response = await server.app.inject({
      method: "POST",
      url: `/api/works/${work.id}/assets`,
      headers: { "content-type": "application/octet-stream" },
      payload,
    });
    return { status: response.statusCode, body: response.json() };
  };
  return { ...server, work, upload };
}

const box = (type: string) =>
  Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from(`ftyp${type}`), Buffer.alloc(200)]);

test("the kind of a file comes from what is in it", async () => {
  const { upload } = await withWork();
  expect(await upload(await picture(64, 32))).toMatchObject({
    status: 200,
    body: { kind: "image", width: 64, height: 32 },
  });
  expect((await upload(box("isom"))).body.kind).toBe("video");
  expect((await upload(box("M4A "))).body.kind).toBe("audio");
  expect((await upload(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, ...Buffer.alloc(99)]))).body.kind).toBe("video");
  expect((await upload(Buffer.concat([Buffer.from("ID3"), Buffer.alloc(99)]))).body.kind).toBe("audio");
  expect((await upload(Buffer.from("WEBVTT\n\n00:00.000 --> 00:01.000\nHola"))).body.kind).toBe("captions");
});

test("what is not a picture, a video or a sound is refused", async () => {
  const { upload, dataDir } = await withWork();
  const refused = { status: 415, body: { error: "file.unsupported" } };
  expect(await upload(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>"))).toEqual(
    refused,
  );
  expect(await upload(Buffer.from("<html><script>alert(1)</script></html>"))).toEqual(refused);
  expect(await upload(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(50)]))).toEqual(
    refused,
  );
  expect(await upload(Buffer.alloc(0))).toEqual(refused);
  expect(
    (await readdir(join(dataDir, "media")).catch(() => [])).filter((name) => name.endsWith(".tmp")),
  ).toEqual([]);
});

test("a file that is too large is refused", async () => {
  const { upload } = await withWork({ maxUpload: 1000 });
  expect(await upload(Buffer.concat([Buffer.from("ID3"), Buffer.alloc(2000)]))).toEqual({
    status: 413,
    body: { error: "file.tooLarge" },
  });
});

test("the same file twice is kept once", async () => {
  const { upload } = await withWork();
  const file = await picture(10, 10);
  expect((await upload(file)).body.src).toBe((await upload(file)).body.src);
});

test("media that no text uses are deleted after some days, and the others stay", async () => {
  const { app, upload, request, work, db, store, dataDir } = await withWork();
  const status = async (src: string) => (await app.inject(`/api/assets/${src}`)).statusCode;
  const used = (await upload(await picture(10, 10, "#111111"))).body;
  const unused = (await upload(await picture(10, 10, "#222222"))).body;
  const cover = (await upload(await picture(10, 10, "#333333"))).body;
  await request("PUT", `/works/${work.id}/cover`, { assetId: cover.src });
  await request("PUT", `/chapters/${work.chapterId}/draft`, {
    title: null,
    baseVersion: 0,
    document: {
      version: 1,
      footnotes: [],
      blocks: [{ id: "m", type: "media", media: { kind: "image", src: used.src, alt: "" } }],
    },
  });
  await app.inject(`/api/assets/${unused.src}/size/160`);
  const later = new Date(Date.now() + 8 * 86_400_000);
  await collectGarbage(db, store, new Date());
  expect(await status(unused.src)).toBe(200);
  await collectGarbage(db, store, later);
  expect(await status(unused.src)).toBe(404);
  expect(await status(used.src)).toBe(200);
  expect(await status(cover.src)).toBe(200);
  const files = await readdir(join(dataDir, "media"), { recursive: true, withFileTypes: true });
  expect(files.filter((file) => file.isFile())).toHaveLength(2);
});

test("a file left half way by a crash goes away, and one that is arriving does not", async () => {
  const { upload, db, store, dataDir } = await withWork();
  await upload(await picture(10, 10));
  const { writeFile } = await import("node:fs/promises");
  const old = join(dataDir, "media", "old.tmp");
  const fresh = join(dataDir, "media", "fresh.tmp");
  await writeFile(old, "x");
  await writeFile(fresh, "x");
  const yesterday = new Date(Date.now() - 86_400_000);
  await utimes(old, yesterday, yesterday);
  await collectGarbage(db, store, new Date());
  expect(await stat(old).catch(() => null)).toBeNull();
  expect(await stat(fresh).catch(() => null)).not.toBeNull();
});
