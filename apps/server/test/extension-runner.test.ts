import { ExtensionFailure } from "@app/extension-sdk";
import type { HostRequest } from "@app/extension-sdk/sandbox";
import { describe, expect, onTestFinished, test } from "vitest";
import { ExtensionRunner, type RunnerOptions } from "../src/extensions/runner.ts";

const manifest = `export const manifest = { id: "org.example.poems", name: "Poems", version: "1.0.0", api: 1 };`;
const offline = { settings: {}, fetch: () => Promise.reject(new Error("Nobody should ask")) };
const search = (body: string) => ({
  id: "org.example.poems",
  code: `${manifest} export async function search({ text }, settings) { ${body} }`,
});
const asked = { text: "sea", next: null };

function start(options: RunnerOptions = {}) {
  const runner = new ExtensionRunner(options);
  onTestFinished(() => runner.close());
  return runner;
}

describe("an extension in its own program", { timeout: 20_000 }, () => {
  test("answers with what was asked, and its pages come from the server", async () => {
    const runner = start();
    const seen: HostRequest[] = [];
    const fetch = async (request: HostRequest) => {
      seen.push(request);
      return { status: 200, url: request.url, headers: {}, body: "Poem of the sea" };
    };
    const extension = search(`
      const page = await fetch(settings.address + "/?q=" + text);
      return { works: [{ id: "1", title: await page.text(), cover: "javascript:alert(1)" }] };`);
    const found = await runner.call(extension, "search", asked, {
      settings: { address: "https://poems.example.org" },
      fetch,
    });
    expect(found).toEqual({
      sections: [],
      works: [{ id: "1", title: "Poem of the sea", authors: [], cover: null, text: "" }],
      next: null,
    });
    expect(seen).toEqual([{ url: "https://poems.example.org/?q=sea", method: "GET", headers: {} }]);
  });

  test("says what it is, or that it is nothing", async () => {
    const runner = start();
    expect(await runner.describe(`${search("").code} export const getWork = () => {};`)).toMatchObject({
      manifest: { id: "org.example.poems", hosts: [] },
      functions: ["search", "getWork"],
    });
    for (const code of [
      "nothing",
      "export const manifest = {}",
      "while (true) {}",
      manifest.replace("api: 1", "api: 9"),
    ]) {
      await expect(start({ limits: { cpuMs: 200 } }).describe(code), code).rejects.toMatchObject({
        code: "extension.invalid",
      });
    }
  });

  test("gives something else than what was asked", async () => {
    const runner = start();
    for (const body of [
      "return 7",
      "return { works: [{ id: 1 }] }",
      "return null",
      "throw new Error('no')",
    ]) {
      await expect(runner.call(search(body), "search", asked, offline), body).rejects.toMatchObject({
        code: "extension.failed",
      });
    }
    await expect(runner.call(search(""), "getWork", { work: "1" }, offline)).rejects.toMatchObject({
      code: "extension.failed",
    });
  });

  test("tells what the server refused", async () => {
    const fetch = () => Promise.reject(new ExtensionFailure("extension.notAllowed", "other.example"));
    const call = start().call(search("await fetch('https://other.example')"), "search", asked, {
      settings: {},
      fetch,
    });
    await expect(call).rejects.toMatchObject({ code: "extension.notAllowed", detail: "other.example" });
  });

  test("what the interpreter cannot stop ends with its program, and the next one works", async () => {
    const runner = start({ limits: { cpuMs: 300, totalMs: 1000, memoryBytes: 16 * 1024 ** 2 } });
    const body = "const all = []; while (true) all.push('x'.repeat(1e6) + all.length);";
    const started = performance.now();
    await expect(runner.call(search(body), "search", asked, offline)).rejects.toMatchObject({
      code: "extension.tooSlow",
    });
    expect(performance.now() - started).toBeLessThan(5000);
    expect(await runner.call(search("return {}"), "search", asked, offline)).toMatchObject({ works: [] });
  });

  test("one that is stuck does not stop another", async () => {
    const runner = start({ limits: { cpuMs: 1500 } });
    const stuck = runner.call(search("while (true) {}"), "search", asked, offline);
    const other = { ...search("return { next: 'more' }"), id: "org.example.other" };
    let isStuck = true;
    const ended = expect(stuck)
      .rejects.toMatchObject({ code: "extension.tooSlow" })
      .then(() => {
        isStuck = false;
      });
    expect(await runner.call(other, "search", asked, offline)).toMatchObject({ next: "more" });
    expect(isStuck).toBe(true);
    await ended;
  });

  test("stopping it tells whoever was waiting", async () => {
    const runner = start();
    const fetch = () => new Promise<never>(() => {});
    const call = runner.call(search("await fetch('https://a.example')"), "search", asked, {
      settings: {},
      fetch,
    });
    const ended = expect(call).rejects.toMatchObject({ code: "extension.failed" });
    await runner.stop("org.example.poems");
    await ended;
  });

  test("its program could not read the data, start another one or see the settings of the computer", async () => {
    // As if the code had left the interpreter: the same program, with another one inside.
    const { fileURLToPath } = await import("node:url");
    const workerFile = fileURLToPath(new URL("./escaped-worker.ts", import.meta.url));
    process.env.SECRET_OF_THE_SERVER = "secret";
    onTestFinished(() => void delete process.env.SECRET_OF_THE_SERVER);
    const found = await start({ workerFile }).call(search(""), "search", asked, offline);
    const [work] = found.works;
    expect(JSON.parse(work!.id)).toEqual({
      read: "ERR_ACCESS_DENIED",
      write: "ERR_ACCESS_DENIED",
      start: "ERR_ACCESS_DENIED",
      thread: "ERR_ACCESS_DENIED",
      secret: null,
    });
  });
});
