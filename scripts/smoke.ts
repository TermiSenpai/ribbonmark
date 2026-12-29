/**
 * Goes through a new installation as its first person would: account, import, pictures, export, extensions,
 * a copy and going back to it. It is for a server that was made only to be tried, because it writes in it.
 *
 *   node scripts/smoke.ts http://localhost:4300 [code]
 */
import assert from "node:assert/strict";
import { crc32, deflateSync } from "node:zlib";

const [, , address, code] = process.argv;
if (!address) {
  console.error("Say which server: node scripts/smoke.ts http://localhost:4300 [code]");
  process.exit(1);
}

// biome-ignore lint/suspicious/noExplicitAny: it looks at the server from outside, without its types.
type Answer = { status: number; body: Buffer; json: () => any };
let cookie = "";
const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function ask(method: string, path: string, body?: object | Buffer): Promise<Answer> {
  const isFile = Buffer.isBuffer(body);
  const response = await fetch(`${address}/api${path}`, {
    method,
    headers: {
      cookie,
      ...(body && { "content-type": isFile ? "application/octet-stream" : "application/json" }),
    },
    ...(body && { body: isFile ? new Uint8Array(body) : JSON.stringify(body) }),
  });
  const given = response.headers.getSetCookie().map((one) => one.split(";")[0]);
  if (given.length > 0) cookie = given.join("; ");
  const content = Buffer.from(await response.arrayBuffer());
  assert(response.ok, `${method} ${path}: ${response.status} ${content.subarray(0, 300)}`);
  return { status: response.status, body: content, json: () => JSON.parse(content.toString()) };
}

async function until<T>(what: string, look: () => Promise<T | false | undefined>): Promise<T> {
  for (const end = Date.now() + 60_000; Date.now() < end; await later(250)) {
    const found = await look().catch(() => undefined);
    if (found) return found;
  }
  throw new Error(`It took too long: ${what}`);
}

async function importFile(name: string, content: Buffer): Promise<string> {
  const { id } = (await ask("POST", "/imports")).json();
  await ask("POST", `/imports/${id}/files?name=${name}`, content);
  await ask("POST", `/imports/${id}/read`);
  const state = (wanted: string) =>
    until(`${name} ${wanted}`, async () => {
      const found = (await ask("GET", `/imports/${id}`)).json();
      return found.state === wanted && found;
    });
  await state("ready");
  await ask("POST", `/imports/${id}/finish`, { type: "each", units: [{ unit: 0 }] });
  return (await state("done")).works[0].id;
}

/** A picture of one color. */
function png(size: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const whole = Buffer.concat([Buffer.from(type), data]);
    const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(whole));
    return Buffer.concat([length, whole, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2], 8);
  const rows = Buffer.alloc(size * (1 + size * 3), 200);
  for (let row = 0; row < size; row++) rows[row * (1 + size * 3)] = 0;
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const step = async (name: string, run: () => Promise<void>) => {
  await run();
  console.log(`ok   ${name}`);
};

await until("the server answers", async () => (await fetch(`${address}/api/health`)).ok);
await step("the page of the app", async () => {
  const page = await (await fetch(address)).text();
  const script = page.match(/\/assets\/[\w.~-]+\.js/)?.[0];
  assert(script && (await fetch(address + script)).ok);
});
await step("the first account", async () => {
  await ask("POST", "/setup", { name: "smoke", password: "only for a trial", ...(code && { code }) });
});
let workId = "";
let chapterId = "";
await step("a text is imported", async () => {
  workId = await importFile("diary.txt", Buffer.from("Chapter 1\n\nWe sailed.\n\nChapter 2\n\nCalm."));
  const work = (await ask("GET", `/works/${workId}`)).json();
  assert.equal(work.chapters.length, 2);
  chapterId = work.chapters[0].id;
  assert.match((await ask("GET", `/chapters/${chapterId}`)).body.toString(), /We sailed/);
});
await step("a picture is imported and made smaller", async () => {
  const comic = (await ask("GET", `/works/${await importFile("1.png", png(900))}`)).json();
  const smaller = await ask("GET", `/assets/${comic.coverAssetId}/size/160`);
  assert(smaller.body.length > 0);
});
await step("a work is exported", async () => {
  const epub = await ask("GET", `/works/${workId}/export?format=epub`);
  assert.equal(epub.body.subarray(0, 2).toString(), "PK");
});
await step("an extension runs", async () => {
  const [sample] = (await ask("GET", "/admin/extensions"))
    .json()
    .filter(({ id }: { id: string }) => id === "official.template");
  assert(sample);
  await ask("PATCH", `/admin/extensions/${sample.id}`, { enabled: true });
  assert.equal((await ask("GET", "/catalogs")).json().length, 1);
});
await step("the data goes back to a copy", async () => {
  await ask("POST", "/admin/tasks/backup");
  const [copy] = await until("the copy", async () => {
    const copies = (await ask("GET", "/admin/backups")).json();
    return copies.length > 0 && copies;
  });
  assert.equal((await ask("GET", `/admin/backups/${copy.name}/file`)).body.subarray(0, 2).toString(), "PK");
  await ask("DELETE", `/works/${workId}`);
  const isThere = async () => {
    const works: { id: string }[] = (await ask("GET", "/works")).json();
    return works.some(({ id }) => id === workId);
  };
  assert.equal(await isThere(), false);
  await ask("POST", `/admin/backups/${copy.name}/restore`);
  await until("the work is back", isThere);
});
console.log("The installation works.");
