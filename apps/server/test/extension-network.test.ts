import { readdir, readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { describe, expect, onTestFinished, test } from "vitest";
import { ExtensionNetwork, isPublicAddress, type NetworkOptions } from "../src/extensions/network.ts";
import { temporaryFolder } from "./helpers.ts";

type Answer = (request: IncomingMessage, response: ServerResponse) => void;

async function serve(answer: Answer) {
  const server = createServer(answer);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
function open(options: Partial<NetworkOptions> = {}) {
  const network = new ExtensionNetwork({ appName: "Test", ...options });
  onTestFinished(() => network.close());
  return network;
}
const get = (url: string) => ({ url, method: "GET", headers: {} });
const nowhere = { hosts: [], addresses: [] };

describe("which addresses are of everybody", () => {
  test.each([
    "127.0.0.1",
    "0.0.0.0",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "192.0.0.1",
    "192.0.2.1",
    "198.18.0.1",
    "198.51.100.1",
    "203.0.113.1",
    "224.0.0.1",
    "240.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "fe80::1",
    "fc00::1",
    "fd12::1",
    "ff02::1",
    "::ffff:127.0.0.1",
    "::ffff:8.8.8.8",
    "64:ff9b::7f00:1",
    "2002:7f00:1::",
    "2001:0:1::",
    "2001:db8::1",
    "nothing",
    "",
  ])("%s is not", (address) => expect(isPublicAddress(address)).toBe(false));

  test.each(["8.8.8.8", "172.32.0.1", "100.128.0.1", "2606:4700::1111", "2a00:1450::1"])("%s is", (address) =>
    expect(isPublicAddress(address)).toBe(true),
  );
});

describe("where an extension can go", () => {
  const refused = { code: "extension.notAllowed" };

  test("only to what it declared", async () => {
    const network = open({ lookup: async () => ["8.8.8.8"] });
    const allowed = { hosts: ["poems.example.org", "*.example.net"], addresses: [] };
    for (const url of [
      "https://example.org/",
      "https://other.example.org/",
      "https://example.net/",
      "https://poems.example.org.other.com/",
      "https://poems.example.org:8443/",
      "http://poems.example.org/",
      "https://someone:secret@poems.example.org/",
      "file:///etc/passwd",
      "ftp://poems.example.org/",
      "nothing",
    ]) {
      await expect(network.request(get(url), allowed), url).rejects.toMatchObject(refused);
    }
  });

  test.each([["127.0.0.1"], ["192.168.1.20"], ["::1"], ["8.8.8.8", "10.0.0.1"]])(
    "never inside the house, although its name says so: %s",
    async (...found) => {
      const network = open({ lookup: async () => found });
      const allowed = { hosts: ["poems.example.org"], addresses: [] };
      await expect(network.request(get("https://poems.example.org/"), allowed)).rejects.toMatchObject(
        refused,
      );
    },
  );

  test("not to this computer, written in any way", async () => {
    const network = open();
    const port = new URL(await serve((_, response) => response.end("secret"))).port;
    for (const host of [
      "127.0.0.1",
      "localhost",
      "2130706433",
      "0x7f.1",
      "[::1]",
      "[::ffff:127.0.0.1]",
      "0",
    ]) {
      await expect(network.request(get(`http://${host}:${port}/`), nowhere), host).rejects.toMatchObject(
        refused,
      );
    }
  });

  test("to the address that was written for it, and to no other door of that computer", async () => {
    const network = open();
    const catalog = await serve((_, response) => response.end("poems"));
    const other = await serve((_, response) => response.end("secret"));
    const allowed = { hosts: [], addresses: [`${catalog}/opds`] };
    expect(await network.request(get(`${catalog}/other`), allowed)).toMatchObject({
      status: 200,
      body: "poems",
    });
    await expect(network.request(get(other), allowed)).rejects.toMatchObject(refused);
  });

  test("a page cannot send it anywhere else", async () => {
    const network = open();
    const secret = await serve((_, response) => response.end("secret"));
    const catalog = await serve((request, response) => {
      const to = { "/out": secret, "/in": "/end", "/round": "/round" }[request.url ?? ""];
      if (to) response.writeHead(302, { location: to }).end();
      else response.end("the end");
    });
    const allowed = { hosts: [], addresses: [catalog] };
    expect(await network.request(get(`${catalog}/in`), allowed)).toMatchObject({
      url: `${catalog}/end`,
      body: "the end",
    });
    await expect(network.request(get(`${catalog}/out`), allowed)).rejects.toMatchObject(refused);
    await expect(network.request(get(`${catalog}/round`), allowed)).rejects.toMatchObject({
      code: "extension.unreachable",
    });
  });
});

describe("what it sends and what it receives", () => {
  test("it says who asks, and nothing that belongs to anybody", async () => {
    let received: IncomingMessage["headers"] = {};
    let method = "";
    let body = "";
    const network = open();
    const catalog = await serve((request, response) => {
      received = request.headers;
      method = request.method ?? "";
      request
        .on("data", (part) => (body += part))
        .on("end", () => {
          response.setHeader("set-cookie", "a=b").setHeader("x-kind", "poems").end("ok");
        });
    });
    const allowed = { hosts: [], addresses: [catalog] };
    const answer = await network.request(
      {
        url: catalog,
        method: "POST",
        headers: {
          "user-agent": "Another",
          cookie: "a=b",
          referer: "x",
          host: "other",
          accept: "text/plain",
        },
        body: "hello",
        auth: { user: "Inés", password: "clave" },
      },
      allowed,
    );
    expect(received).toMatchObject({
      accept: "text/plain",
      authorization: `Basic ${Buffer.from("Inés:clave").toString("base64")}`,
      host: new URL(catalog).host,
    });
    expect(received["user-agent"]).toMatch(/^Test\b/);
    expect(received).not.toHaveProperty("cookie");
    expect(received).not.toHaveProperty("referer");
    expect([method, body]).toEqual(["POST", "hello"]);
    expect(answer.headers).toMatchObject({ "x-kind": "poems" });
    expect(answer.headers).not.toHaveProperty("set-cookie");
    await expect(
      network.request({ url: catalog, method: "DELETE", headers: {} }, allowed),
    ).rejects.toMatchObject({ code: "extension.notAllowed" });
  });

  test("letters of other times, and compressed answers", async () => {
    const network = open();
    const catalog = await serve((request, response) => {
      if (request.url === "/old") {
        response.setHeader("content-type", "text/html; charset=iso-8859-1").end(Buffer.from("año", "latin1"));
      } else {
        response.setHeader("content-encoding", "gzip").end(gzipSync("poems"));
      }
    });
    const allowed = { hosts: [], addresses: [catalog] };
    expect((await network.request(get(`${catalog}/old`), allowed)).body).toBe("año");
    expect((await network.request(get(catalog), allowed)).body).toBe("poems");
  });

  test("not more than it should, also when it is compressed", async () => {
    const network = open({ maxTextBytes: 1000 });
    const catalog = await serve((request, response) => {
      if (request.url === "/bomb")
        response.setHeader("content-encoding", "gzip").end(gzipSync("x".repeat(1e6)));
      else response.end("x".repeat(1e5));
    });
    const allowed = { hosts: [], addresses: [catalog] };
    for (const path of ["/", "/bomb"]) {
      await expect(network.request(get(catalog + path), allowed)).rejects.toMatchObject({
        code: "extension.tooMany",
      });
    }
  });

  test("it does not wait forever", async () => {
    const network = open({ waitMs: 100 });
    const catalog = await serve((request, response) => {
      if (request.url === "/half") response.write("half");
    });
    const allowed = { hosts: [], addresses: [catalog] };
    for (const path of ["/", "/half"]) {
      await expect(network.request(get(catalog + path), allowed)).rejects.toMatchObject({
        code: "extension.unreachable",
      });
    }
  });

  test("a file goes to the disk, and nothing is left of one that is too big", async () => {
    const network = open();
    const catalog = await serve((request, response) => {
      if (request.url === "/no") response.statusCode = 404;
      response.setHeader("content-type", "application/epub+zip").end("x".repeat(5000));
    });
    const folder = await temporaryFolder();
    const allowed = { hosts: [], addresses: [catalog] };
    const file = { url: `${catalog}/book`, path: `${folder}/book`, maxBytes: 6000 };
    expect(await network.download(file, allowed)).toMatchObject({ size: 5000, mime: "application/epub+zip" });
    expect(await readFile(file.path, "utf8")).toHaveLength(5000);
    await expect(
      network.download({ ...file, path: `${folder}/big`, maxBytes: 100 }, allowed),
    ).rejects.toMatchObject({ code: "extension.tooMany" });
    await expect(
      network.download({ ...file, url: `${catalog}/no`, path: `${folder}/no` }, allowed),
    ).rejects.toMatchObject({ code: "extension.unreachable", detail: "HTTP 404" });
    expect(await readdir(folder)).toEqual(["book"]);
  });
});
