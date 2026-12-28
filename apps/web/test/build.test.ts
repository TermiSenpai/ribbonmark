import { fileURLToPath } from "node:url";
import { build } from "vite";
import { expect, test } from "vitest";

test("the built styles keep the light and dark colors of the tokens", async () => {
  const result = await build({
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "silent",
    build: { write: false },
  });
  const outputs = Array.isArray(result) ? result : [result];
  const css = outputs
    .flatMap((item) => ("output" in item ? item.output : []))
    .filter((file) => file.type === "asset" && file.fileName.endsWith(".css"))
    .map((file) => String("source" in file ? file.source : ""))
    .join("\n");
  expect(css).toMatch(/--color-text:light-dark\(/);
  expect(css).toMatch(/:where\(html\)\{[^}]*color-scheme:light dark/);
}, 30_000);
