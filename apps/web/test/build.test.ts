import { fileURLToPath } from "node:url";
import { build } from "vite";
import { beforeAll, expect, test } from "vitest";

const files = new Map<string, string>();

beforeAll(async () => {
  const result = await build({
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "silent",
    build: { write: false },
  });
  for (const item of Array.isArray(result) ? result : [result])
    for (const file of "output" in item ? item.output : [])
      files.set(file.fileName, String(file.type === "asset" ? file.source : file.code));
}, 60_000);

test("the built styles keep the light and dark colors of the tokens", () => {
  const css = [...files].flatMap(([name, text]) => (name.endsWith(".css") ? [text] : [])).join("\n");
  expect(css).toMatch(/--color-text:light-dark\(/);
  expect(css).toMatch(/:where\(html\)\{[^}]*color-scheme:light dark/);
});

test("the service worker keeps every file with which the app opens", () => {
  const worker = files.get("sw.js") ?? "";
  // The word inside quotes is the kind of a notice.
  expect(worker).not.toMatch(/(?<!["'`])\bimport\s*[({"'`]|__SHELL__|__NOTICES__/);
  const page = files.get("index.html") ?? "";
  const needed = [...page.matchAll(/(?:src|href)="(\/(?:assets\/|look\.js)[^"]+)"/g)].map(
    ([, path]) => path!,
  );
  expect(needed.length).toBeGreaterThan(2);
  for (const path of needed) expect(worker).toContain(path);
  // Everything that is loaded later, so that any page can be opened.
  for (const name of files.keys()) if (/^assets\/.*\.js$/.test(name)) expect(worker).toContain(`/${name}`);
  expect(worker).toMatch(/literata-latin-opsz-normal/);
  expect(worker).not.toMatch(/cyrillic/);
});

test("no schema is made before it is said that code cannot be generated", () => {
  const isSaid = (code: string) => code.search(/jitless:\s*(?:!0|true)/);
  const withIt = [...files.values()].filter((code) => isSaid(code) !== -1);
  const schemas = [...files.values()].filter((code) => code.includes("showsCarousel:"));
  expect(schemas.some((code) => withIt.includes(code))).toBe(true);
});

test("each language is in a file of its own, and the notices in all of them", () => {
  const start = [...files].find(([name]) => /^assets\/index-.*\.js$/.test(name))![1];
  expect(start).not.toContain("Continuar leyendo");
  expect(start).not.toContain("Continue reading");
  const worker = files.get("sw.js") ?? "";
  expect(worker).toContain("Los avisos funcionan");
  expect(worker).toContain("Notifications work");
  // Only to try the app.
  expect([...files.values()].join()).not.toContain("en-XA");
});

test("the app can be installed", () => {
  const manifest = JSON.parse(files.get("manifest.webmanifest") ?? "{}");
  expect(manifest).toMatchObject({ name: "Ribbonmark", display: "standalone", start_url: "/" });
  expect(manifest.icons).toContainEqual(expect.objectContaining({ purpose: "maskable" }));
  const english = JSON.parse(files.get("manifest-en.webmanifest") ?? "{}");
  expect(english).toMatchObject({
    id: manifest.id,
    lang: "en",
    shortcuts: [{ name: "Continue reading" }, {}, {}],
  });
  const page = files.get("index.html") ?? "";
  expect(page).toContain('rel="manifest"');
  // The look is put on before the first paint, and it needs them there.
  expect(page.lastIndexOf('name="theme-color"')).toBeGreaterThan(0);
  expect(page.lastIndexOf('name="theme-color"')).toBeLessThan(page.indexOf("/look.js"));
});
