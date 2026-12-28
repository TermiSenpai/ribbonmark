import { mkdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { sliceHeight } from "@app/api-contract";
import sharp from "sharp";
import { expect, test } from "vitest";
import { openDatabase } from "../src/db/database.ts";
import { chapters } from "../src/db/schema.ts";
import { fingerprint, picture, sampleWork, startServer, temporaryFolder, writeWork } from "./helpers.ts";

async function linked(files?: Record<string, string | Buffer>) {
  const folder = await temporaryFolder();
  await writeWork(folder, files ?? (await sampleWork()));
  const server = await startServer({ linkedFolders: [folder] });
  const [work] = await server.get("/works");
  return { ...server, folder, work, detail: () => server.get(`/works/${work.id}`) };
}

test("a linked folder becomes a work with its chapters in order", async () => {
  const { work, detail } = await linked();
  expect(work).toMatchObject({
    title: "La sal",
    authors: ["Inés"],
    synopsis: "Un faro.",
    language: "es",
    chapterCount: 2,
    available: true,
    reading: null,
    newChapters: [],
  });
  const { chapters, warnings } = await detail();
  expect(chapters.map((c: { number: string; title: string }) => [c.number, c.title])).toEqual([
    ["1", "El faro"],
    ["2", "La sal"],
  ]);
  expect(warnings).toEqual([]);
});

test("the folder is left exactly as it was", async () => {
  const folder = await temporaryFolder();
  await writeWork(folder, await sampleWork());
  const before = await fingerprint(folder);
  const server = await startServer({ linkedFolders: [folder] });
  await server.request("POST", "/library/refresh");
  expect(await fingerprint(folder)).toBe(before);
});

test("a chapter comes with its text, its neighbours and measured pictures", async () => {
  const { detail, get, app } = await linked();
  const [first, second] = (await detail()).chapters;
  const chapter = await get(`/chapters/${first.id}`);
  expect(chapter).toMatchObject({
    title: "El faro",
    revision: 1,
    previousId: null,
    nextId: second.id,
    position: null,
  });
  const [, figure, last] = chapter.document.blocks;
  expect(last.content[0].text).toContain("10:30");
  expect(figure.media).toMatchObject({
    kind: "image",
    alt: "El faro de noche",
    caption: "El faro",
    width: 64,
    height: 32,
  });

  const asset = await app.inject(`/api/assets/${figure.media.src}`);
  expect(asset.statusCode).toBe(200);
  expect(asset.headers["content-type"]).toBe("image/png");
  expect(asset.rawPayload.length).toBeGreaterThan(50);
  const part = await app.inject({ url: `/api/assets/${figure.media.src}`, headers: { range: "bytes=0-9" } });
  expect(part.statusCode).toBe(206);
  expect(part.rawPayload.length).toBe(10);
});

test("reading a folder again without changes keeps the revision", async () => {
  const { request, detail, get } = await linked();
  expect((await request("POST", "/library/refresh")).body).toEqual({ changed: false });
  expect((await get(`/chapters/${(await detail()).chapters[0].id}`)).revision).toBe(1);
});

test("an edited chapter gets a new revision and keeps the ids of what did not change", async () => {
  const { folder, request, detail, get } = await linked();
  const { id } = (await detail()).chapters[0];
  const before = await get(`/chapters/${id}`);
  await writeFile(
    join(folder, "01-el-faro.md"),
    "# El faro viejo\n\nUn párrafo nuevo al principio del capítulo.\n\nLa primera noche no durmió nadie en la casa del farero.",
  );
  expect((await request("POST", "/library/refresh")).body).toEqual({ changed: true });
  const after = await get(`/chapters/${id}`);
  expect(after).toMatchObject({ revision: 2, title: "El faro viejo" });
  expect(after.document.blocks[1].id).toBe(before.document.blocks[0].id);
});

test("a picture that arrives later, or changes, reaches the chapter", async () => {
  const files = await sampleWork();
  const { "media/faro.png": _, ...withoutPicture } = files;
  const { folder, request, detail, get } = await linked(withoutPicture);
  const { chapters, warnings } = await detail();
  expect(warnings).toEqual([{ code: "media.notFound", detail: "media/faro.png", file: "01-el-faro.md" }]);
  const figure = async () => (await get(`/chapters/${chapters[0].id}`)).document.blocks[1].media;
  expect(await figure()).toMatchObject({ src: "media/faro.png" });

  await writeWork(folder, { "media/faro.png": await picture(100, 50) });
  expect((await request("POST", "/library/refresh")).body).toEqual({ changed: true });
  const arrived = await figure();
  expect(arrived).toMatchObject({ width: 100, height: 50 });
  expect((await detail()).warnings).toEqual([]);

  await writeWork(folder, { "media/faro.png": await picture(30, 40, "#aa0000") });
  await request("POST", "/library/refresh");
  expect(await figure()).toMatchObject({ width: 30, height: 40 });
  expect((await figure()).src).not.toBe(arrived.src);
});

test("a chapter written later is announced as new", async () => {
  const { folder, request, get } = await linked();
  await writeWork(folder, { "03-el-norte.md": "# El norte\n\nEl viento cambió." });
  await request("POST", "/library/refresh");
  const [work] = await get("/works");
  expect(work.chapterCount).toBe(3);
  expect(work.newChapters.map((c: { title: string }) => c.title)).toEqual(["El norte"]);
});

test("a renamed file is the same chapter", async () => {
  const { folder, request, detail } = await linked();
  const [, second] = (await detail()).chapters;
  await rename(join(folder, "02-la-sal.md"), join(folder, "02-la-sal-y-el-mar.md"));
  await request("POST", "/library/refresh");
  const { chapters } = await detail();
  expect(chapters).toHaveLength(2);
  expect(chapters[1].id).toBe(second.id);
});

test("a deleted chapter disappears and comes back as the same one", async () => {
  const { folder, request, detail, get } = await linked();
  const [first, second] = (await detail()).chapters;
  await rename(join(folder, "02-la-sal.md"), join(folder, "guardado.txt"));
  await request("POST", "/library/refresh");
  expect((await detail()).chapters).toHaveLength(1);
  expect((await get(`/chapters/${first.id}`)).nextId).toBeNull();
  await rename(join(folder, "guardado.txt"), join(folder, "02-la-sal.md"));
  await request("POST", "/library/refresh");
  expect((await detail()).chapters[1].id).toBe(second.id);
});

test("a file caught while it is being saved does not empty the chapter", async () => {
  const { folder, request, detail, get } = await linked();
  const { id } = (await detail()).chapters[0];
  await writeFile(join(folder, "01-el-faro.md"), "");
  await request("POST", "/library/refresh");
  expect((await get(`/chapters/${id}`)).document.blocks).toHaveLength(3);
  expect((await detail()).warnings).toContainEqual({ code: "chapter.empty", file: "01-el-faro.md" });
});

test("if the folder goes away the work can still be read", async () => {
  const { folder, request, detail, get } = await linked();
  await rename(folder, `${folder}-moved`);
  await request("POST", "/library/refresh");
  const work = await detail();
  expect(work).toMatchObject({ available: false, chapterCount: 2 });
  expect((await get(`/chapters/${work.chapters[0].id}`)).document.blocks).toHaveLength(3);
  await rename(`${folder}-moved`, folder);
  await request("POST", "/library/refresh");
  expect((await detail()).available).toBe(true);
});

test("nothing outside the work folder can be reached through a link", async (context) => {
  const outside = await temporaryFolder();
  await writeWork(outside, { "secret.png": await picture(5, 5) });
  const folder = await temporaryFolder();
  await writeWork(folder, {
    "work.yaml": "title: Enlace",
    "01-a.md": "# A\n\nTexto.\n\n![x](media/secret.png)",
  });
  try {
    await symlink(outside, join(folder, "media"), "junction");
  } catch {
    context.skip();
  }
  const server = await startServer({ linkedFolders: [folder] });
  const [work] = await server.get("/works");
  expect((await server.get(`/works/${work.id}`)).warnings).toEqual([
    { code: "media.notFound", detail: "media/secret.png", file: "01-a.md" },
  ]);
});

test("a work without a data file is named after its folder", async () => {
  const folder = join(await temporaryFolder(), "Mi historia");
  await mkdir(folder);
  await writeWork(folder, { "texto.md": "Solo un texto." });
  const server = await startServer({ linkedFolders: [folder] });
  expect((await server.get("/works"))[0]).toMatchObject({ title: "Mi historia", chapterCount: 1 });
});

test("a folder that does not exist does not stop the server", async () => {
  const server = await startServer({ linkedFolders: [join(await temporaryFolder(), "nada")] });
  expect(await server.get("/works")).toEqual([]);
});

test("refreshing twice at once does not duplicate anything", async () => {
  const { folder, request, detail } = await linked();
  await writeWork(folder, { "03-c.md": "# C\n\nTexto.", "media/b.png": await picture(9, 9) });
  await Promise.all([1, 2, 3].map(() => request("POST", "/library/refresh")));
  expect((await detail()).chapters).toHaveLength(3);
});

test("a cover that is removed is no longer shown", async () => {
  const { folder, request, detail } = await linked();
  expect((await detail()).coverAssetId).toBeTruthy();
  await rm(join(folder, "cover.png"));
  await request("POST", "/library/refresh");
  expect((await detail()).coverAssetId).toBeNull();
});

test("a video takes its still and captions from the files with its name", async () => {
  const { folder, request, detail, get } = await linked({
    "01-a.md": "# A\n\n![Olas](media/olas.mp4)",
    "media/olas.mp4": Buffer.from("not really a video"),
    "media/olas.vtt": "WEBVTT\n\n00:00.000 --> 00:01.000\nHola",
  });
  const media = async () =>
    (await get(`/chapters/${(await detail()).chapters[0].id}`)).document.blocks[0].media;
  const before = await media();
  expect(before.poster).toBeUndefined();
  expect((await detail()).warnings).toEqual([]);

  await writeWork(folder, { "media/olas.jpg": await picture(32, 18) });
  expect((await request("POST", "/library/refresh")).body).toEqual({ changed: true });
  const after = await media();
  expect(after).toMatchObject({ kind: "video", captions: before.captions, width: 32, height: 18 });
  expect(after.poster).toEqual(expect.any(String));
});

test("captions are served as captions", async () => {
  const { detail, get, app } = await linked({
    "01-a.md": "# A\n\n![Olas](media/olas.mp4)",
    "media/olas.mp4": Buffer.from("not really a video"),
    "media/olas.vtt": "WEBVTT\n",
  });
  const { document } = await get(`/chapters/${(await detail()).chapters[0].id}`);
  const response = await app.inject(`/api/assets/${document.blocks[0].media.captions}`);
  expect(response.headers["content-type"]).toBe("text/vtt; charset=utf-8");
});

test("an animation has a still picture, and other files do not", async () => {
  const frame = (color: string) =>
    sharp({ create: { width: 8, height: 8, channels: 3, background: color } })
      .png()
      .toBuffer();
  const gif = await sharp([await frame("#ff0000"), await frame("#0000ff")], { join: { animated: true } })
    .gif()
    .toBuffer();
  const { detail, get, app } = await linked({
    "01-a.md": "# A\n\n![Luz](media/luz.gif)\n\n![Viento](media/viento.mp3)",
    "media/luz.gif": gif,
    "media/viento.mp3": Buffer.from("not really a sound"),
  });
  const { blocks } = (await get(`/chapters/${(await detail()).chapters[0].id}`)).document;
  expect(blocks[0].media.animated).toBe(true);
  const still = await app.inject(`/api/assets/${blocks[0].media.src}/still`);
  expect(still.headers["content-type"]).toBe("image/webp");
  expect((await sharp(still.rawPayload).metadata()).pages ?? 1).toBe(1);
  expect((await app.inject(`/api/assets/${blocks[1].media.src}/still`)).statusCode).toBe(404);
});

test("a very tall picture can be asked for in slices", async () => {
  const strip = await sharp({
    create: { width: 40, height: sliceHeight * 2 + 100, channels: 3, background: "#ff0000" },
  })
    .png()
    .toBuffer();
  const { detail, get, app } = await linked({ "01-a.md": "# A\n\n![Tira](a.png)", "a.png": strip });
  const { blocks } = (await get(`/chapters/${(await detail()).chapters[0].id}`)).document;
  const slice = (index: number) => app.inject(`/api/assets/${blocks[0].media.src}/slice/${index}`);
  const sizes = await Promise.all(
    [0, 1, 2].map(async (index) => (await sharp((await slice(index)).rawPayload).metadata()).height),
  );
  expect(sizes).toEqual([sliceHeight, sliceHeight, 100]);
  expect((await slice(3)).statusCode).toBe(404);
});

test("the list of chapters says who tells each one", async () => {
  const { detail } = await linked({
    "01-a.md": "# A\n\n## POV: Inés\n\nTexto.",
    "02-b.md": "# B\n\nTexto.",
  });
  const { chapters } = await detail();
  expect(chapters.map((chapter: { narrator: string | null }) => chapter.narrator)).toEqual(["Inés", null]);
});

test("chapters read by an older version are read again without changing the text", async () => {
  const folder = await temporaryFolder();
  await writeWork(folder, { "01-a.md": "# A\n\n## POV: Inés\n\nTexto." });
  const first = await startServer({ linkedFolders: [folder] });
  const [work] = await first.get("/works");
  await first.close();

  const { db, sqlite } = await openDatabase(first.dataDir);
  db.update(chapters).set({ importVersion: 0, narrator: null }).run();
  sqlite.close();

  const second = await startServer({ dataDir: first.dataDir, linkedFolders: [folder] });
  const [chapter] = (await second.get(`/works/${work.id}`)).chapters;
  expect(chapter.narrator).toBe("Inés");
  expect((await second.get(`/chapters/${chapter.id}`)).revision).toBe(1);
});
