import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { installable } from "./installable.ts";
import { APP_NAME } from "./src/app-config.ts";
import { translations } from "./translations.ts";

export default defineConfig({
  plugins: [
    react(),
    { name: "app-name", transformIndexHtml: (html) => html.replaceAll("%APP_NAME%", APP_NAME) },
    translations(),
    installable(),
  ],
  server: {
    host: "127.0.0.1",
    port: Number(process.env.WEB_PORT ?? 4310),
    strictPort: true,
    // With its own host, because the server only listens to the page that it serves.
    proxy: Object.fromEntries(
      ["/api", "/opds"].map((path) => [
        path,
        { target: `http://127.0.0.1:${process.env.PORT ?? 4311}`, changeOrigin: false },
      ]),
    ),
  },
  build: {
    target: "baseline-widely-available",
    // The oldest browsers with light-dark(), which carries every color of the interface.
    cssTarget: ["chrome123", "edge123", "firefox120", "safari17.5"],
    // What most screens use goes together. Without this it is some sixty small files, and over HTTP/1.1 they
    // are asked for six at a time.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "base",
              test: /node_modules[\\/](?!lucide-react|prosemirror|orderedmap|rope-sequence|w3c-keyname)/,
              minShareCount: 3,
              priority: 2,
            },
            { name: "common", minShareCount: 8, priority: 1 },
          ],
        },
      },
    },
  },
});
