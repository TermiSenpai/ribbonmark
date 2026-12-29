import { describe, expect, test } from "vitest";
import { callExtension, describeExtension, type Host } from "../src/sandbox.ts";

const manifest = `export const manifest = {
  id: "org.example.poems", name: "Poems", version: "1.0.0", api: 1, hosts: ["poems.example.org"],
};`;
const offline: Host = {
  fetch: async () => {
    throw new Error("Nobody should ask");
  },
};
const quick = { cpuMs: 1000, totalMs: 3000, memoryBytes: 16 * 1024 ** 2 };
/** What `search` gives, with that text inside it. */
const run = (body: string, host: Host = offline, before = "") =>
  callExtension({
    code: `${manifest}\n${before}\nexport async function search(query) { ${body} }`,
    name: "search",
    args: [{ text: "sea" }],
    host,
    limits: quick,
  });

describe("what an extension can do", () => {
  test("it receives data and gives data", async () => {
    expect(await run("return { asked: query.text, list: [1, null, 'ñ'] };")).toEqual({
      asked: "sea",
      list: [1, null, "ñ"],
    });
  });

  test("it says what it is and what it can do", async () => {
    const works =
      "export const getWork = () => {}; export async function search() {}; export const other = 1;";
    expect(await describeExtension(`${manifest} ${works}`, quick)).toMatchObject({
      manifest: { id: "org.example.poems", version: "1.0.0" },
      functions: ["search", "getWork"],
    });
    for (const code of [
      "export const other = 1;",
      "this is not code",
      manifest,
      `${manifest} export const getWork = () => {};`,
      `${manifest} ${works} export const getChapter = () => {};`,
      `${manifest.replace("poems.example.org", "192.168.1.1")} ${works}`,
      `${manifest.replace("api: 1", "api: 2")} ${works}`,
    ]) {
      await expect(describeExtension(code, quick), code).rejects.toMatchObject({ code: "extension.invalid" });
    }
  });

  test("an answer that is an error explains why it failed, unless it goes on", async () => {
    const host: Host = {
      fetch: async ({ url }) => ({ status: Number(url.slice(-3)), url, headers: {}, body: "" }),
    };
    const ask = (status: number) => `const page = await fetch("https://poems.example.org/${status}");`;
    const fails = `${ask(401)} throw new Error("no")`;
    await expect(run(fails, host)).rejects.toMatchObject({ code: "extension.noAccess", detail: "HTTP 401" });
    await expect(run(`${ask(500)} return page.json()`, host)).rejects.toMatchObject({
      code: "extension.unreachable",
    });
    await expect(run(`${ask(404)} { ${ask(200)} } throw new Error("no")`, host)).rejects.toMatchObject({
      code: "extension.failed",
    });
    expect(await run(`${ask(404)} return page.ok`, host)).toBe(false);
  });

  test("it asks for pages, several at the same time, and only through the server", async () => {
    const asked: string[] = [];
    const host: Host = {
      fetch: async ({ url, method, headers }) => {
        asked.push(`${method} ${url} ${headers.accept ?? ""}`);
        await new Promise((resolve) => setTimeout(resolve, 20));
        return { status: 200, url, headers: { "content-type": "application/json" }, body: `{"at":"${url}"}` };
      },
    };
    const body = `
      const pages = await Promise.all(["/a", "/b"].map((path) =>
        fetch("https://poems.example.org" + path, { headers: { Accept: "text/plain" } })));
      return [pages[0].ok, await pages[0].json(), (await pages[1].text()).length, pages[0].headers["content-type"]];`;
    expect(await run(body, host)).toEqual([
      true,
      { at: "https://poems.example.org/a" },
      36,
      "application/json",
    ]);
    expect(asked).toEqual([
      "GET https://poems.example.org/a text/plain",
      "GET https://poems.example.org/b text/plain",
    ]);
  });

  test("it reads pages and feeds as a tree, and completes addresses", async () => {
    const body = `
      const page = parseHtml("<p class=x>One <b>two</b><script>bad()</script></p>");
      const feed = parseXml("<a:feed xmlns:a='x'><a:id>7</a:id></a:feed>");
      return [find(page, "p")[0].attributes.class, textOf(find(page, "b")[0]), find(feed, "id").map(textOf),
        resolveUrl("../c?d=1", "https://x.example/a/b/")];`;
    expect(await run(body)).toEqual(["x", "two", ["7"], "https://x.example/a/c?d=1"]);
  });

  test("what the server refuses is an error that it can handle", async () => {
    const host: Host = {
      fetch: async () => {
        throw Object.assign(new Error("no"), { code: "extension.notAllowed", detail: "other.example" });
      },
    };
    expect(
      await run("try { await fetch('https://other.example') } catch (e) { return 'refused' }", host),
    ).toBe("refused");
    // Told as it was, and not as whatever the extension says of it.
    await expect(run("await fetch('https://other.example')", host)).rejects.toMatchObject({
      code: "extension.notAllowed",
      detail: "other.example",
    });
  });
});

describe("what an extension cannot do", () => {
  test.each([
    ["the program of the server", "return [typeof process, typeof require, typeof module, typeof Buffer]"],
    [
      "the program through a constructor",
      "return [].concat(...[fetch, parseXml, query, console.log].map((x) => x.constructor.constructor('return [typeof process, typeof require]')()))",
    ],
    [
      "what connects it with the server",
      "return Object.getOwnPropertyNames(globalThis).filter((n) => /host|^__/i.test(n))",
    ],
    [
      "timers, workers and memory of the browser",
      "return [typeof setTimeout, typeof Worker, typeof WebAssembly, typeof XMLHttpRequest]",
    ],
  ])("reach %s", async (_, body) => {
    const found = (await run(body)) as unknown[];
    expect(found.filter((type) => type !== "undefined")).toEqual([]);
  });

  test.each([
    ["the disk", "await import('node:fs')"],
    ["another file", "await import('./other.js')"],
    ["an address", "await import('https://evil.example/x.js')"],
  ])("import %s", async (_, body) => {
    await expect(run(body)).rejects.toMatchObject({ code: "extension.failed" });
  });

  test("import when it is loaded", async () => {
    await expect(run("return 1", offline, "import fs from 'node:fs';")).rejects.toMatchObject({
      code: "extension.failed",
    });
  });

  test.each([
    ["a loop", "while (true) {}", "extension.tooSlow"],
    [
      "a loop that catches everything",
      "while (true) { try { while (true) {} } catch {} }",
      "extension.tooSlow",
    ],
    [
      "promises without end",
      "const again = () => Promise.resolve().then(again); await again();",
      /tooSlow|failed/,
    ],
    ["a slow expression", "return /^(a+)+$/.test('a'.repeat(40) + 'b')", "extension.tooSlow"],
    ["a promise that nobody keeps", "await new Promise(() => {})", "extension.failed"],
    ["all the memory", "const all = []; while (true) all.push({ all: [all.length] });", "extension.noMemory"],
    ["all the memory at once", "return new Uint8Array(1e9).length", "extension.noMemory"],
    ["calls without end", "const f = () => f() + 1; return f();", "extension.failed"],
    ["too much of an answer", "return 'x'.repeat(9e6)", "extension.noMemory"],
  ])("take the server with %s", async (_, body, code) => {
    const started = performance.now();
    await expect(run(body)).rejects.toMatchObject({ code: expect.stringMatching(code) });
    expect(performance.now() - started).toBeLessThan(6000);
    // And the next one works.
    expect(await run("return 1")).toBe(1);
  });

  test("wait forever for a page", async () => {
    const host: Host = { fetch: () => new Promise(() => {}) };
    await expect(run("await fetch('https://poems.example.org')", host)).rejects.toMatchObject({
      code: "extension.tooSlow",
    });
  });

  test("ask for pages without end", async () => {
    let asked = 0;
    const host: Host = {
      fetch: async ({ url }) => {
        asked += 1;
        return { status: 200, url, headers: {}, body: "" };
      },
    };
    const body = "for (;;) await fetch('https://poems.example.org')";
    await expect(run(body, host)).rejects.toMatchObject({ code: expect.stringMatching(/tooMany|tooSlow/) });
    expect(asked).toBeLessThanOrEqual(200);
  });

  test("change what the server does with its answer", async () => {
    const before =
      "JSON.stringify = () => '{\"fake\":1}'; JSON.parse = () => ({}); Object.prototype.polluted = 1;";
    expect(await run("return { text: query.text }", offline, before)).toEqual({ text: "sea" });
    const answer = await run('return JSON.parse(\'{"__proto__":{"admin":true}}\')');
    expect((answer as { admin?: boolean }).admin).toBeUndefined();
    expect(({} as { polluted?: number }).polluted).toBeUndefined();
  });

  test("keep something from one call to the next", async () => {
    const body = "globalThis.count = (globalThis.count ?? 0) + 1; return globalThis.count;";
    expect([await run(body), await run(body)]).toEqual([1, 1]);
  });
});
