/** The boundaries described in CLAUDE.md. */
const forbid = (name, from, to) => ({ name, severity: "error", from: { path: from }, to: { path: to } });

module.exports = {
  forbidden: [
    forbid(
      "content-is-pure",
      "^packages/content/src",
      "^(packages/(?!content/)|apps/)|node_modules/(?!zod/|\\.pnpm/zod)",
    ),
    forbid(
      "importers-know-only-content",
      "^packages/importers/src",
      "^(packages/(?!content/|importers/)|apps/)",
    ),
    forbid(
      "exporters-know-only-content",
      "^packages/exporters/src",
      "^(packages/(?!content/|exporters/)|apps/)",
    ),
    forbid(
      "extension-contract-knows-nobody",
      "^packages/extension-sdk/src",
      "^(packages/(?!extension-sdk/)|apps/)|node_modules/.*(fastify|better-sqlite3|drizzle)",
    ),
    forbid(
      "ui-is-presentational",
      "^packages/ui/src",
      "^(packages/(?!ui/)|apps/)|node_modules/.*(@tanstack|i18next)",
    ),
    forbid(
      "reader-knows-no-server",
      "^packages/reader/src",
      "^(packages/(api-contract|importers|exporters|i18n)/|apps/)|node_modules/.*(@tanstack|i18next)",
    ),
    forbid(
      "editor-knows-no-server",
      "^packages/editor/src",
      "^(packages/(api-contract|importers|exporters|i18n)/|apps/)|node_modules/.*(@tanstack|i18next)",
    ),
    forbid("reader-knows-no-editor", "^packages/(reader|ui)/", "^packages/editor/"),
    forbid(
      "contract-knows-only-content",
      "^packages/api-contract/src",
      "^(packages/(?!content/|api-contract/)|apps/)",
    ),
    forbid(
      "web-reaches-server-through-contract",
      "^apps/web/",
      "^(apps/server/|packages/(importers|exporters)/)",
    ),
    forbid(
      "server-has-no-interface",
      "^apps/server/src",
      "^(apps/web/|packages/(ui|reader|editor|i18n)/)|node_modules/.*react",
    ),
    { name: "no-cycles", severity: "error", from: {}, to: { circular: true } },
    // virtual:languages is made by apps/web/translations.ts.
    {
      name: "no-missing",
      severity: "error",
      from: {},
      to: { couldNotResolve: true, pathNot: "^(mdast|virtual:languages)$" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(^|/)dist(-next)?/|\\.module\\.css$" },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "types", "default"],
      extensions: [".ts", ".tsx", ".js", ".mjs", ".cjs", ".json", ".css"],
    },
  },
};
