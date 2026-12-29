import { blockText } from "@app/content";
import { expect, test } from "vitest";
import { type FileTree, openArchive, type ReadUnit, readTree } from "../src/index.ts";
import { zip } from "./zip.ts";

const tree = (files: Record<string, string>): FileTree => ({
  paths: Object.keys(files),
  has: (path) => path in files,
  read: async (path) => Buffer.from(files[path]!),
});
const summary = (units: ReadUnit[]) =>
  units.map((unit) =>
    "error" in unit
      ? [unit.name, unit.error]
      : [
          unit.name,
          unit.work.format,
          unit.work.work.title,
          unit.work.chapters.map(({ title, document }) => [title, ...document.blocks.map(blockText)]),
        ],
  );

test("the folder of an author, with its media where the chapter says", async () => {
  const [unit] = await readTree(
    tree({
      "obra/work.yaml": "title: El faro\nlanguage: es\nkind: rareza",
      "obra/cover.jpg": "c",
      "obra/02-dos.md": "# Dos\n\n![Mar](media/mar.mp4)\n\n![No](media/no.png)",
      "obra/01-uno.md": "# Uno\n\nHola[^1].\n\n[^1]: Nota",
      "obra/media/mar.mp4": "v",
      "obra/media/mar.jpg": "p",
      "obra/media/mar.vtt": "w",
      "obra/notas/ideas.md": "# Ideas",
    }),
    "",
  );
  expect(summary([unit!])).toEqual([
    [
      "obra",
      "markdown",
      "El faro",
      [
        ["Uno", "Hola."],
        ["Dos", ""],
      ],
    ],
  ]);
  if (!unit || "error" in unit) throw new Error();
  expect(unit.work.cover).toBe("obra/cover.jpg");
  expect(unit.work.chapters[1]!.document.blocks).toMatchObject([
    {
      media: {
        kind: "video",
        src: "obra/media/mar.mp4",
        poster: "obra/media/mar.jpg",
        captions: "obra/media/mar.vtt",
      },
    },
  ]);
  expect(unit.work.warnings).toEqual([
    { code: "work.invalidField", detail: "kind" },
    { code: "media.notFound", detail: "obra/media/no.png" },
  ]);
});

test("one Markdown file with a title for every chapter", async () => {
  expect(
    summary(
      await readTree(tree({ "El mar.md": "# Uno\n\na[^n]\n\n## Parte\n\nb\n\n# Dos\n\nc\n\n[^n]: x" }), ""),
    ),
  ).toEqual([
    [
      "El mar.md",
      "markdown",
      "El mar",
      [
        ["Uno", "a", "Parte", "b"],
        ["Dos", "c"],
      ],
    ],
  ]);
  expect(summary(await readTree(tree({ "cuento.md": "# Las doce\n\na" }), ""))).toEqual([
    ["cuento.md", "markdown", "Las doce", [["Las doce", "a"]]],
  ]);
});

test("pages in the order that their index gives them", async () => {
  const files = {
    "web/index.html": '<title>El mar</title><a href="b.html">Uno</a> <a href="a.html">Dos</a>',
    "web/a.html": "<h1>Dos</h1><p>d</p>",
    "web/b.html": '<link rel="stylesheet" href="e.css"><h1>Uno</h1><p class="i">u</p>',
    "web/e.css": ".i{font-style:italic}",
  };
  const units = await readTree(tree(files), "mar.zip");
  expect(summary(units)).toEqual([
    [
      "mar.zip",
      "html",
      "El mar",
      [
        ["Uno", "u"],
        ["Dos", "d"],
      ],
    ],
  ]);
  expect(JSON.stringify(units)).toContain("italic");
});

test("a page with several chapters", async () => {
  const source = "<title>El mar</title><h1>El mar</h1><h2>Uno</h2><p>a</p><h2>Dos</h2><p>b</p>";
  expect(summary(await readTree(tree({ "mar.html": source }), ""))).toEqual([
    [
      "mar.html",
      "html",
      "El mar",
      [
        ["Uno", "a"],
        ["Dos", "b"],
      ],
    ],
  ]);
});

test("every text by itself, and what cannot be read does not stop the rest", async () => {
  expect(
    summary(
      await readTree(tree({ "a.txt": "Hola.", "b.pdf": "x", "c.txt": "", "d.epub": "x", "e.png": "x" }), ""),
    ),
  ).toEqual([
    ["a.txt", "text", "A", [[null, "Hola."]]],
    ["b.pdf", "import.unsupported"],
    ["c.txt", "import.nothing"],
    ["d.epub", "import.unsupported"],
  ]);
  expect(summary(await readTree(tree({ "e.xyz": "x" }), "fotos.zip"))).toEqual([
    ["fotos.zip", "import.nothing"],
  ]);
});

const manifest = {
  type: "work-package",
  version: 1,
  work: { title: "El faro", language: "es", kind: "novel" },
  cover: "media/c.jpg",
  chapters: [{ title: "Uno", file: "chapters/1.json" }],
};
const chapter = {
  version: 1,
  blocks: [
    { id: "a1", type: "paragraph", content: [{ type: "text", text: "Hola" }] },
    { id: "a2", type: "media", media: { kind: "image", src: "media/faro.png", alt: "" } },
    { id: "a3", type: "media", media: { kind: "image", src: "../../secreto.png", alt: "" } },
  ],
  footnotes: [],
};

test("a full copy of a work comes back with its ids, and only with files of its own", async () => {
  const files = {
    "manifest.json": JSON.stringify(manifest),
    "chapters/1.json": JSON.stringify(chapter),
    "media/c.jpg": "c",
    "media/faro.png": "f",
  };
  const [unit] = await readTree(await openArchive(await zip(files)), "copia.zip");
  if (!unit || "error" in unit) throw new Error();
  expect(unit.work).toMatchObject({ format: "package", work: manifest.work, cover: "media/c.jpg" });
  expect(unit.work.chapters[0]!.document.blocks.map(({ id }) => id)).toEqual(["a1", "a2"]);
  expect(unit.work.warnings).toEqual([{ code: "media.notFound", detail: "../../secreto.png" }]);

  const broken = tree({ ...files, "chapters/1.json": '{"version":1,"blocks":[{"type":"paragraph"}]}' });
  expect(summary(await readTree(broken, "copia.zip"))).toEqual([["copia.zip", "import.damaged"]]);
});

test("pages with their data next to them, as a catalog leaves them, are as many chapters as pages", async () => {
  const headings = "<h2>Capítulo 1</h2><p>Uno</p><h2>Capítulo 2</h2><p>Dos</p>";
  const data = "title: El faro\nauthors: [Inés]\nlanguage: gl\nstatus: ongoing";
  const [unit] = await readTree(
    tree({
      "faro/work.yaml": data,
      "faro/0001.html": `<title>Primero</title><p>.</p>${headings}`,
      "faro/cover.jpg": "c",
    }),
    "",
  );
  if (!unit || "error" in unit) throw new Error();
  expect(unit.work).toMatchObject({
    format: "html",
    work: { title: "El faro", authors: ["Inés"], language: "gl", status: "ongoing" },
    cover: "faro/cover.jpg",
    chapters: [{ title: "Primero" }],
    warnings: [],
  });
  expect(unit.work.chapters[0]!.document.blocks).toHaveLength(5);
});
