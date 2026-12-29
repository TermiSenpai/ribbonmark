import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "vite";
import tokens from "../../design/tokens.json" with { type: "json" };
import texts from "../../packages/i18n/src/locales/es.json" with { type: "json" };
import { APP_NAME } from "./src/app-config.ts";

const pathOf = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const MANIFEST = "manifest.webmanifest";
const { dark, light } = tokens.color.surface;

/** What the device needs to know to install the app. */
export const manifest = {
  id: "/",
  name: APP_NAME,
  short_name: APP_NAME,
  description: texts.app.description,
  lang: "es",
  start_url: "/",
  scope: "/",
  display: "standalone",
  background_color: dark,
  theme_color: dark,
  categories: ["books", "entertainment"],
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
  shortcuts: [
    { name: texts.home.continue, url: "/continue" },
    { name: texts.nav.library, url: "/library" },
    { name: texts.downloads.title, url: "/downloads" },
  ],
};

/** Files with a fixed name. The page asks for this one with its version, because it goes with the styles. */
const LOOK = "/look.js";
const PUBLIC = ["/favicon.svg", "/icon-192.png"];
/** Letters of other alphabets wait until a text needs them. */
const isFirst = (file: string) =>
  /\.(?:js|css|webp)$/.test(file) || /(?:archivo|literata)-latin-(?!ext)/.test(file);

const hash = (...parts: (string | Uint8Array)[]) => {
  const sum = createHash("sha256");
  for (const part of parts) sum.update(part);
  return sum.digest("hex").slice(0, 12);
};

/** Makes the manifest, and the service worker that opens the app without the server. */
export function installable(): Plugin {
  let isBuild = false;
  return {
    name: "installable",
    configResolved(config) {
      isBuild = config.command === "build";
    },
    configureServer({ middlewares }) {
      middlewares.use(`/${MANIFEST}`, (_, response) => {
        response.setHeader("content-type", "application/manifest+json").end(JSON.stringify(manifest));
      });
    },
    async transformIndexHtml(html) {
      const look = isBuild ? `${LOOK}?v=${hash(await readFile(pathOf(`public${LOOK}`)))}` : LOOK;
      return {
        html: html.replace(LOOK, look),
        tags: [
          { tag: "link", attrs: { rel: "manifest", href: `/${MANIFEST}` } },
          { tag: "link", attrs: { rel: "apple-touch-icon", href: "/apple-touch-icon.png" } },
          ...Object.entries({ light, dark }).map(([mode, content]) => ({
            tag: "meta",
            attrs: {
              name: "theme-color",
              media: `(prefers-color-scheme: ${mode})`,
              content,
              "data-of": mode,
            },
          })),
        ],
      };
    },
    generateBundle: {
      // After the page itself has been written.
      order: "post",
      async handler(_, bundle) {
        const page = bundle["index.html"];
        if (page?.type !== "asset") return;
        const look = String(page.source).match(/\/look\.js\?v=\w+/)?.[0];
        const files = [
          "/",
          ...(look ? [look] : []),
          ...PUBLIC,
          ...Object.keys(bundle)
            .filter(isFirst)
            .map((name) => `/${name}`)
            .sort(),
        ];
        const shell = { version: hash(String(page.source), ...files), files };
        this.emitFile({ type: "asset", fileName: MANIFEST, source: JSON.stringify(manifest) });
        this.emitFile({ type: "asset", fileName: "sw.js", source: await serviceWorker(shell) });
      },
    },
  };
}

/** In a single file and without modules, because not every browser takes them there. */
async function serviceWorker(shell: { version: string; files: string[] }) {
  const result = await build({
    configFile: false,
    logLevel: "warn",
    publicDir: false,
    define: {
      __SHELL__: JSON.stringify(shell),
      __NOTICES__: JSON.stringify({ language: "es", texts: texts.notices }),
    },
    build: {
      write: false,
      target: "baseline-widely-available",
      lib: { entry: pathOf("../../packages/offline/src/worker.ts"), formats: ["iife"], name: "worker" },
    },
  });
  const [output] = Array.isArray(result) ? result : [result];
  const chunk = output && "output" in output ? output.output.find(({ type }) => type === "chunk") : undefined;
  if (chunk?.type !== "chunk") throw new Error("The service worker was not made");
  return chunk.code;
}
