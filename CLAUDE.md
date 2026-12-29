# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Current state

All the phases of the development plan are done, and the repository is public: <https://github.com/TermiSenpai/ribbonmark>. No version has been released yet. Working: linked folders, home with the featured work, work page, reader with settings and saved position, and its media: GIF, video, audio, picture viewer, galleries, story blocks and footnotes; highlights, notes and bookmarks; library with filters, lists, series, album, updates and text search; writing works in the app, with drafts, history, trash and daily backups; importing files with a review of their chapters, and exporting works; novels by pages, comics, manga, vertical strips and PDF; reading activity, ratings, reading aloud, settings with accessibility and shortcuts, and personal data as a file; accounts with roles, invitations and libraries, administration, and other devices of the home network; installing the app, reading without connection, synchronization and notices; extensions with their repositories, catalogs, works that are followed, and the library as an OPDS catalog for other apps; Spanish and English. Section 9 of the development plan lists what only the owner can decide, and the notes of each phase say what could not be tried here.

The source of truth is [docs/specs/2026-12-28-reader-app-design.md](docs/specs/2026-12-28-reader-app-design.md) (in Spanish). Section 25 lists the open decisions.

The behavior of the reader, the home and creating a work is described in detail in [docs/plans/2026-12-28-mvp-plan.md](docs/plans/2026-12-28-mvp-plan.md) (in Spanish).

The owner's own novel is the real test content. It lives outside of this repository, in the folder that `LINKED_FOLDERS` gives in `.env`. Treat it as read-only, never read the `notas/` folder beside it, never name it in what is published, and never copy its text into this repository.

[docs/plans/2026-12-28-development-plan.md](docs/plans/2026-12-28-development-plan.md) (in Spanish) sets the order of work: phases with their "done when", the tasks of the current phase, which screens belong to each one, and the tool versions already checked together. Linting uses Biome because `typescript-eslint` does not support TypeScript 7.

`UI.pen` holds the design: home in light and dark, every other screen in dark only, plus the `Component Library`, `Design Tokens` and `Brand` frames. It is encrypted, so open it only with the Pencil MCP tools. Build new screens from the library components instead of drawing loose shapes. The canvas links to the images in `design/covers/` and `design/art/`, so do not move or rename them.

`design/tokens.json` is the source for colors, type and measures. Each color has a dark value, a light value and its use; `contrast` lists the pairs that must stay readable. The owner chose to define light mode through tokens only, so do not draw light versions of the screens. The variables in `UI.pen` mirror it: change both together.

## Commands

```sh
pnpm dev            # development version: web on 4310, API on 4311, data in .data/dev, with the invented works of scripts/samples.ts; sign in with admin / admin
pnpm read           # reading version on 4300, data in .data/reading (read.cmd does the same)
pnpm read:update    # run the checks, build, and replace the reading version
pnpm restore        # list the daily backups of the reading version; with a date, go back to that one
pnpm check          # types, Biome, Stylelint, package boundaries and tests; run it before finishing
pnpm vitest run packages/content/test/locator.test.ts   # one test file; add -t "name" for one test
pnpm lint:fix       # format
pnpm tokens         # regenerate packages/ui/src/tokens.css after editing design/tokens.json
pnpm db:generate    # new migration after editing apps/server/src/db/schema.ts
node scripts/smoke.ts http://localhost:<port> [code]   # goes through a new, empty server as its first person would; it writes in it
```

- **The reading version belongs to the owner**, who reads their novel in it while the app is developed. Never test in it: opening a chapter there changes their progress. Test in the development version, or in a throwaway server with its own `PORT`, `DATA_DIR` and `LINKED_FOLDERS`.
- **The account `admin` / `admin` exists only in `pnpm dev`** (`DEV_ACCOUNT`, set by `scripts/dev.ts`). Any other version asks to create the first one.
- `scripts/build.ts` makes the production build for `read.ts` and for the `Dockerfile`. The image could not be built on the owner's computer, which has no Docker.
- `.env` holds `LINKED_FOLDERS` (absolute paths separated by `;`); see `.env.example`.
- Packages export TypeScript source with `.ts` import extensions, and Node runs it by stripping types: no enums, parameter properties or namespaces.
- Guides for people are complete in each language: `README.md`, `CHANGELOG.md` and `docs/en` in English; `README.es.md`, `CHANGELOG.es.md` and `docs/es`, with the same file names, in Spanish. Each one links only to its own language. Change both with what they describe, with the button names of that language; `scripts/test/docs.test.ts` checks the pairs and every link. The files in `.github` are only doors to them.
- `.github/workflows` runs the checks and tries the Docker image with `scripts/smoke.ts`. A tag `v1.2.3` publishes, with the notes of `CHANGELOG.md`.
- Raise `IMPORT_VERSION` in `packages/importers` when the same file would now give a different document; otherwise chapters already in the library are not read again.
- Look at visual changes in a production build too. It has already broken colors that were right in development.

## What this is

A self-hosted, multi-user web app (PWA) for reading novels with images, GIFs, video and audio. It must work equally well for a 900-chapter series and a single-chapter story, and later cover manga, comics and webtoons. Works enter through file import, a built-in editor, read-only watched folders, and sandboxed source extensions.

## Decided by the owner

- All code is in English: identifiers, comments, commits, translation keys.
- The UI ships in Spanish (Castilian) first. No user-facing string is hardcoded. A new text goes in `es.json` and `en.json` at once: a test asks for both complete. The other languages come from the community, and each one is only a file in `packages/i18n/src/locales`; [docs/en/translating.md](docs/en/translating.md) has the glossary.
- The repository will be public, under the MIT license for now.
- The UI has its own design. The owner rejected a close copy of olympuszyz.com, so do not drift back toward it. They like the mobile home layout: keep its organization.
- Red is the main color, not the whole palette: use it for primary actions, the newest chapter and the active section. Backgrounds stay neutral in light and dark modes, and reading progress is blue. Errors are orange (`danger`) so they do not read as the brand red.
- The UI is modular and stays untouched when other code changes. Edit it only for new functionality, a visual or accessibility bug, or a design change the owner asks for.
- The UI works from a phone to 4K and beyond, and rescales by itself. Everything hangs from the root font size (`--screen-scale`, in `apps/web/src/look.ts`), so write every measure in `rem`, icons included: a `px` stays small on a big screen. Pages fill the width up to `--page-max`; only text keeps a line length.
- The app is called Ribbonmark. Keep the name in a single config file, `packages/api-contract/src/app.ts`. The logo files are in `design/logo/`, and the `Brand` frame of `UI.pen` holds the same logo as components: change both together.

## Architecture

pnpm monorepo in strict TypeScript: React + Vite in `apps/web`, Fastify + SQLite (Drizzle, FTS5) in `apps/server`, shared code in `packages/`. It ships as one Docker container.

Boundaries that span several packages:

- `packages/content` holds the versioned block schema, sanitizer and locators. It must not depend on React, Node or the database.
- `packages/reader` renders content and emits position events. It makes no network requests, because both the reader and the editor preview use it.
- `packages/editor` edits the same blocks with ProseMirror and shows media with `packages/reader`. It receives how to upload and never talks to the server. The reader does not know the editor exists, and only the writing screens load it.
- `packages/importers` turns a file into a normalized document plus warnings. Importers never write to the database. The server runs them in a child process with a memory limit (`apps/server/src/importing/reader.ts`), because a hostile file can exhaust it.
- The pages of a PDF are drawn there with `@hyzyla/pdfium`. It is also a dependency of `apps/server` so that the build leaves it outside and it finds its `.wasm`.
- `packages/exporters` writes a work as EPUB, as CBZ, as the Markdown folder that is read back, or as a complete package. What goes out has to come back the same: a new kind of block needs both ways and a test.
- `packages/extension-sdk` is what an extension is: its manifest, what it can give and the interpreter that runs it, QuickJS. It knows nobody else. The server runs each extension in a process without disk or network (`apps/server/src/extensions/runner.ts`), and does the requests itself.
- `extensions/` has the ones that come with the app: plain JavaScript with its types in comments, checked like the rest. `extension.d.ts` and [docs/en/extensions.md](docs/en/extensions.md) are what others write theirs with: change them together with the contract.
- `packages/offline` is the service worker: it opens the app and answers with downloaded media when the server does not. It knows nothing of the data, which `apps/web/src/offline` keeps for each person. It does not run in `pnpm dev`, so try it in a build.
- The web app reaches the server only through `packages/api-contract`.
- Each screen is loaded when it is opened (`lazyRouteComponent` in `apps/web/src/router.tsx`). Do not import one from the code that every page needs.
- `packages/ui` is presentational: data and callbacks arrive as props. No requests, routes, business rules or literal user-facing strings.
- In `apps/web`, connectors fetch data and map it to what a screen expects; screens only arrange `packages/ui` components. An API change is absorbed in the connector, so component props must not mirror API shapes.
- Colors and measures come only from tokens. Extend a component with a new variant, optional prop or slot rather than changing an existing one.

Model rules that are easy to break:

- **A single-chapter work is a normal work with one chapter**, not a separate type. The UI adapts to the chapter count.
- **`kind` and `readingProfile` are independent.** `kind` (novel, manga…) is metadata; `readingProfile` (`flow`, `paged`, `strip`, `fixed`) picks the renderer and can be overridden per chapter.
- **A page of a comic is an image block of a normal chapter.** The profile only chooses how it is shown, and a chapter with more pictures than text is told by its pictures (`isPictorial`).
- **In the reader, scrolling only scrolls.** The wheel never turns a page and never shows the bars: those come with a click in the centre or `Esc`. The owner asked for it.
- **What someone reads, notes or chooses belongs to them, not to the work.** A new table with a `user_id` also goes in `apps/server/src/personal-data.ts`, with its test: what is downloaded has to come back the same.
- **The look is applied before the app loads**, by `apps/web/public/look.js`. It mirrors `apps/web/src/look.ts`: change both together.
- **What a person changes can arrive late.** States, read chapters, ratings, preferences and reader settings go through `ChangeStore` (`apps/web/src/offline/changes.ts`), with the date of the change in `x-changed-at`; the server applies one only if it is the last (`apps/server/src/changes.ts`). A new change of this kind needs both, and only sends what changed.
- **Reading position is a `Locator`**, not a percentage: block id, then nearby quote, then percentage. Block ids must survive edits and re-imports. Notes use an `Anchor` (start, end, quote and the text around it), relocated on every new revision; a note without its place is kept and shown as such, never dropped.
- **Chapter revisions are immutable.** Publishing creates a new revision.
- **What is being written is a draft**, apart from the chapter: readers never see it. A save says which version it was written over, and a different one is a conflict that the writer decides. Whatever is replaced goes to the history.
- **Files in watched folders are never modified.** Editing such a work creates a managed copy.
- **The server returns error codes, not sentences**, so that the client can translate them.
- **Library permissions also apply to media files, covers and search results.** Every route says who can use it (`config.access`), or the server does not start. What someone cannot see does not exist for them: `notFound`, not `forbidden`.
- **`ExtensionNetwork` is the only way out for an extension**, also for the covers and files that it points to. The home network is closed except for the exact addresses that whoever administers writes.
- **An extension gives files or chapters, and never writes in the library.** They become an import, with the same readers and the same review.
- **What the browser keeps for a person goes through `personalStorage`**, never straight to `localStorage`: a device can be shared.

## Extensions policy

The repository must not include, link to, or recommend extensions for unauthorized sources, nor code that bypasses DRM, paywalls or anti-bot systems. Section 4.4 of the spec explains the legal precedent.
