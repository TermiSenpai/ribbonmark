import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { onTestFinished } from "vitest";

export const sha256Of = (text: string) => createHash("sha256").update(text).digest("hex");

/** An invented extension. */
export const extensionFile = ({ id = "org.example.poems", version = "1.0.0", ...rest } = {}, body = "") => {
  const manifest = { id, name: "Poemas", description: "Unos poemas.", version, api: 1, ...rest };
  return `export const manifest = ${JSON.stringify(manifest)};
${body || "export const browse = () => ({}); export const getWork = () => ({ id: '1', title: 'Uno' });"}`;
};

export type Page =
  string | Buffer | { status?: number; headers?: Record<string, string>; body?: string | Buffer };

/** A place of the internet, in this computer. */
export async function site(pages: Record<string, Page | ((request: IncomingMessage) => Page)>) {
  const asked: string[] = [];
  const answer = (request: IncomingMessage, response: ServerResponse) => {
    const url = request.url ?? "/";
    asked.push(url);
    const found = pages[url] ?? pages[url.split("?")[0]!];
    const page = typeof found === "function" ? found(request) : (found ?? { status: 404 });
    const {
      status = 200,
      headers = {},
      body = "",
    } = typeof page === "string" || Buffer.isBuffer(page) ? { body: page } : page;
    response.writeHead(status, headers).end(body);
  };
  const server = createServer(answer);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
  });
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked, pages };
}
