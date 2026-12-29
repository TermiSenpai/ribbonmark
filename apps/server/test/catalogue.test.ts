import { stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { expect, test } from "vitest";
import { picture, sampleWork, startServer, temporaryFolder, writeWork } from "./helpers.ts";

const wav = Buffer.from("RIFF$\0\0\0WAVEfmt ");

async function library(files: Record<string, string | Buffer> = {}) {
  const folder = await temporaryFolder();
  await writeWork(folder, {
    ...(await sampleWork()),
    "work.yaml": [
      'title: "La sal"',
      "authors: [Inés]",
      "series: La costa sin mar",
      "seriesNumber: 1",
      "year: 2026",
      "ageRating: 12",
      "originalTitle: The salt",
    ].join("\n"),
    "03-la-canción.md":
      "# La canción\n\n![Viento](media/viento.wav)\n\n**«Una canción», dijo.** La canción de la sal.",
    "media/viento.wav": wav,
    ...files,
  });
  const server = await startServer({ linkedFolders: [folder] });
  const [work] = await server.get("/works");
  const detail = await server.get(`/works/${work.id}`);
  const read = (index: number, chapterProgress: number, finished = false, readAt = new Date()) => {
    const chapterId = detail.chapters[index].id;
    return server.request("PUT", `/chapters/${chapterId}/position`, {
      locator: {
        chapterId,
        contentRevision: 1,
        target: { type: "block", blockId: "x", charOffset: 0 },
        chapterProgress,
      },
      readAt: readAt.toISOString(),
      finished,
    });
  };
  const summary = async () => (await server.get("/works"))[0];
  return { ...server, folder, work, chapters: detail.chapters, detail, read, summary };
}

test("a work tells its series, its year and the media it has", async () => {
  const { work, chapters, detail } = await library();
  expect(work).toMatchObject({
    series: "La costa sin mar",
    seriesNumber: 1,
    year: 2026,
    ageRating: "12",
    originalTitle: "The salt",
    media: { images: 1, animations: 0, videos: 0, audios: 1 },
  });
  expect(chapters.map((chapter: { media: { images: number } }) => chapter.media.images)).toEqual([1, 0, 0]);
  expect(detail.excerpt).toBe("La primera noche no durmió nadie en la casa del farero.");
  expect(detail.files.map((file: { path: string }) => file.path)).toContain("01-el-faro.md");
});

test("the state of a work follows what is read", async () => {
  const { work, chapters, read, summary, request } = await library();
  expect((await summary()).state).toBe("pending");
  await read(0, 0.5);
  expect((await summary()).state).toBe("reading");

  await request("PUT", `/works/${work.id}/state`, { state: "paused" });
  expect((await summary()).state).toBe("paused");
  // Opening it again is enough to leave the pause.
  await new Promise((resolve) => setTimeout(resolve, 5));
  await read(0, 0.6);
  expect((await summary()).state).toBe("reading");

  await request("PUT", `/works/${work.id}/chapters/read`, {
    chapterIds: chapters.map(({ id }: { id: string }) => id),
    finished: true,
  });
  expect((await summary()).state).toBe("finished");
  expect((await request("PUT", `/works/${work.id}/state`, { state: "lost" })).status).toBe(400);
  expect((await request("PUT", "/works/none/state", { state: "paused" })).status).toBe(404);
});

test("a work says which chapter to open, skipping the ones already read", async () => {
  const { work, chapters, read, summary, request } = await library();
  const [first, second, third] = chapters.map(({ id }: { id: string }) => id);
  const next = async () => (await summary()).next?.id;
  expect((await summary()).next).toEqual({ id: first, number: chapters[0].number });
  await read(0, 0.5);
  expect(await next()).toBe(first);

  await request("PUT", `/works/${work.id}/chapters/read`, { chapterIds: [second], finished: true });
  await read(0, 1, true, new Date(Date.now() + 1000));
  expect(await next()).toBe(third);
  // At the end, whatever was left behind.
  await request("PUT", `/works/${work.id}/chapters/read`, { chapterIds: [second], finished: false });
  await read(2, 1, true, new Date(Date.now() + 2000));
  expect(await next()).toBe(second);
  await request("PUT", `/works/${work.id}/chapters/read`, { chapterIds: [second], finished: true });
  expect((await summary()).next).toBeNull();
});

test("chapters can be marked as read or unread without losing the place in the others", async () => {
  const { work, chapters, read, get, summary, request } = await library();
  const mark = (indexes: number[], finished: boolean) =>
    request("PUT", `/works/${work.id}/chapters/read`, {
      chapterIds: indexes.map((index) => chapters[index].id),
      finished,
    });
  await mark([0, 1], true);
  expect((await summary()).reading).toMatchObject({ chapterId: chapters[1].id, chapterFinished: true });
  await read(2, 0.4);
  await mark([0], false);
  await mark([0], true);
  expect((await summary()).reading).toMatchObject({ chapterId: chapters[2].id, chapterProgress: 0.4 });
  await mark([0, 1], false);
  const after = (await get(`/works/${work.id}`)).chapters;
  expect(after.map((chapter: { finished: boolean }) => chapter.finished)).toEqual([false, false, false]);
  expect(after[2].progress).toBe(0.4);
  const foreign = { chapterIds: ["other"], finished: true };
  expect((await request("PUT", `/works/${work.id}/chapters/read`, foreign)).status).toBe(404);
});

test("lists keep their own order, and an automatic one keeps its rules", async () => {
  const { work, get, request } = await library();
  const id = crypto.randomUUID();
  expect((await request("PUT", `/lists/${id}`, { name: "Para esta noche", rules: null })).status).toBe(204);
  expect((await request("PUT", `/lists/${id}/works`, { workIds: [work.id] })).status).toBe(204);
  expect((await request("PUT", `/lists/${id}/works`, { workIds: ["none"] })).status).toBe(404);
  const smart = crypto.randomUUID();
  await request("PUT", `/lists/${smart}`, { name: "Con audio", rules: { media: ["audios"] } });
  expect(await get("/lists")).toEqual([
    { id, name: "Para esta noche", rules: null, workIds: [work.id] },
    { id: smart, name: "Con audio", rules: { media: ["audios"] }, workIds: [] },
  ]);
  expect((await request("PUT", `/lists/${id}`, { name: " ", rules: null })).status).toBe(400);
  await request("DELETE", `/lists/${id}`);
  expect((await get("/lists")).map((list: { id: string }) => list.id)).toEqual([smart]);
});

test("preferences are saved one by one", async () => {
  const { get, request } = await library();
  await request("PATCH", "/me/preferences", { library: { view: "table", sort: "title" } });
  const answer = await request("PATCH", "/me/preferences", { updatesSeenAt: "2026-12-28T10:00:00.000Z" });
  expect(answer.body).toEqual({
    library: { view: "table", sort: "title" },
    updatesSeenAt: "2026-12-28T10:00:00.000Z",
  });
  expect(await get("/me/preferences")).toEqual(answer.body);
  expect((await request("PATCH", "/me/preferences", { library: { view: "?" } })).status).toBe(400);
});

test("the text is found without accents, with its exact place", async () => {
  const { get, chapters } = await library();
  const { passages, chapters: titles } = await get("/search?q=cancion%20sal");
  expect(titles).toEqual([]);
  expect(passages).toHaveLength(1);
  const [hit] = passages;
  expect(hit).toMatchObject({ chapterId: chapters[2].id, chapterNumber: "3", workTitle: "La sal" });
  expect(`${hit.before}[${hit.match}]${hit.after}`).toBe("«Una [canción]», dijo. La canción de la sal.");
  expect(hit.offset).toBe(5);

  expect((await get("/search?q=canc")).chapters).toMatchObject([{ chapterId: chapters[2].id }]);
  expect((await get("/search?q=%22la%20sal%20lo%22")).passages).toMatchObject([{ chapterNumber: "2" }]);
  // Signs with a meaning in the search language are only text here.
  for (const query of ['"', "sal*", "NEAR(", "a:b", "-"]) {
    expect(await get(`/search?q=${encodeURIComponent(query)}`)).toHaveProperty("passages");
  }
});

test("a search can stay within what has been read", async () => {
  const { get, read } = await library();
  const count = async () => (await get("/search?q=sal&read=true")).passages.length;
  expect(await count()).toBe(0);
  await read(1, 1, true);
  expect(await count()).toBe(1);
  await read(2, 0);
  expect(await count()).toBe(1);
  await read(2, 0.9);
  expect(await count()).toBe(2);
});

test("the search follows the changes of a chapter", async () => {
  const { get, request, folder } = await library();
  await writeFile(join(folder, "02-la-sal.md"), "# La sal\n\nAhora hay ceniza en las ventanas.");
  await request("POST", "/library/refresh");
  expect((await get("/search?q=ceniza")).passages).toHaveLength(1);
  expect((await get("/search?q=cubria")).passages).toHaveLength(0);
});

test("the album lists the media in reading order and tells what has not been reached", async () => {
  const { get, work, read, chapters } = await library();
  await read(0, 0.9);
  const album = await get(`/works/${work.id}/media`);
  expect(album).toMatchObject([
    {
      kind: "image",
      chapterId: chapters[0].id,
      chapterNumber: "1",
      title: "El faro",
      width: 64,
      reached: true,
    },
    { kind: "audio", chapterId: chapters[2].id, title: "Viento", reached: false },
  ]);
});

test("covers come in the size they are shown at", async () => {
  const { app, work } = await library({ "cover.png": await picture(900, 1350) });
  const response = await app.inject(`/api/assets/${work.coverAssetId}/size/320`);
  expect(response.headers["content-type"]).toBe("image/webp");
  expect((await sharp(response.rawPayload).metadata()).width).toBe(320);
  expect((await app.inject(`/api/assets/${work.coverAssetId}/size/321`)).statusCode).toBe(400);
});

test("a cover asked for several times at once reaches everyone", async () => {
  const { app, work } = await library({ "cover.png": await picture(900, 1350) });
  const ask = () => app.inject(`/api/assets/${work.coverAssetId}/size/160`);
  const answers = await Promise.all(Array.from({ length: 12 }, ask));
  expect(answers.map(({ statusCode }) => statusCode)).toEqual(Array(12).fill(200));
});

test("tells what each chapter takes on a device before it is downloaded", async () => {
  const { folder, get, work, chapters } = await library();
  const { size } = await stat(join(folder, "media/faro.png"));
  const sizes = await get(`/works/${work.id}/sizes`);
  expect(sizes).toMatchObject([
    { id: chapters[0].id, revision: 1, pictures: size, sounds: 0 },
    { id: chapters[1].id, revision: 1, pictures: 0, sounds: 0 },
    { id: chapters[2].id, revision: 1, pictures: 0, sounds: wav.length },
  ]);
  expect(sizes[1].text).toBeGreaterThan(20);
});

test("a picture whose file is missing is neither counted nor in the album", async () => {
  const { get, work } = await library({ "04-el-hueco.md": "# El hueco\n\n![Nada](media/nada.png)" });
  expect(work.media.images).toBe(1);
  expect(await get(`/works/${work.id}/media`)).toHaveLength(2);
});
