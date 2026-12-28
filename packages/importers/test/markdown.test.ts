import { type Block, blockText, countWords } from "@app/content";
import { expect, test } from "vitest";
import { narratorOf, parseChapter } from "../src/index.ts";

const blocks = (source: string) => parseChapter(source).document.blocks;
const texts = (source: string) => blocks(source).map(blockText);
const types = (source: string) => blocks(source).map((b) => b.type);

test("the first heading is the title and does not stay in the text", () => {
  const chapter = parseChapter("# La llegada\n\n## POV: Mirta\n\nEra tarde.\n");
  expect(chapter.title).toBe("La llegada");
  expect(chapter.document.blocks).toMatchObject([{ type: "heading", level: 2 }, { type: "paragraph" }]);
});

test("a chapter without a title is imported with a warning", () => {
  const chapter = parseChapter("Era tarde.");
  expect(chapter.title).toBeNull();
  expect(chapter.warnings).toEqual([{ code: "chapter.missingTitle" }]);
});

test("an empty chapter is reported", () => {
  expect(parseChapter("# Vacío\n").warnings).toEqual([{ code: "chapter.empty" }]);
});

test("byte order mark and Windows line endings are accepted", () => {
  const chapter = parseChapter("\uFEFF# Uno\r\n\r\nHola\r\nmundo.\r\n");
  expect(chapter.title).toBe("Uno");
  expect(chapter.document.blocks.map(blockText)).toEqual(["Hola mundo."]);
});

test("*** is a scene break", () => {
  expect(types("# T\n\nUno.\n\n***\n\nDos.")).toEqual(["paragraph", "sceneBreak", "paragraph"]);
});

test("times and glued colons are text, not directives", () => {
  const source = "# T\n\nEran las 10:30. Dijo:no vuelvas. Y ::nota al principio.\n\n::suelto aquí\n";
  expect(texts(source)).toEqual(["Eran las 10:30. Dijo:no vuelvas. Y ::nota al principio.", "::suelto aquí"]);
});

test("formatting inside text that looks like a directive survives", () => {
  expect(texts("# T\n\nDijo:hola[mi *amor*]{x=1} y ya.")).toEqual(["Dijo:hola[mi amor]{x=1} y ya."]);
});

test("bold, italic and nested marks", () => {
  expect(blocks("# T\n\nEl **pozo** y *el **eco***.")[0]).toMatchObject({
    content: [
      { text: "El " },
      { text: "pozo", marks: [{ type: "bold" }] },
      { text: " y " },
      { text: "el ", marks: [{ type: "italic" }] },
      { text: "eco", marks: [{ type: "italic" }, { type: "bold" }] },
      { text: "." },
    ],
  });
});

test("dialogue starting with a dash is a paragraph, not a list", () => {
  expect(types("# T\n\n—Hola —dijo.\n\n—Adiós.")).toEqual(["paragraph", "paragraph"]);
});

test("special blocks", () => {
  const source =
    "# T\n\n:::letter\nQuerida Ana:\n\nNo vuelvas.\n:::\n\n:::details[Mapa del reino]\nAl norte, nieve.\n:::";
  expect(blocks(source)).toMatchObject([
    { type: "callout", kind: "letter", blocks: [{ type: "paragraph" }, { type: "paragraph" }] },
    { type: "callout", kind: "details", title: "Mapa del reino", blocks: [{ type: "paragraph" }] },
  ]);
});

test("verse keeps its line breaks", () => {
  expect(blocks("# T\n\n:::verse\nUna luz\nque se apaga\n:::")).toMatchObject([{ type: "verse" }]);
  expect(texts("# T\n\n:::verse\nUna luz\nque se apaga\n:::")).toEqual(["Una luz\nque se apaga"]);
});

test("an unknown special block keeps its text and warns", () => {
  const chapter = parseChapter("# T\n\n:::profecia\nCaerá la torre.\n:::");
  expect(chapter.document.blocks.map(blockText)).toEqual(["Caerá la torre."]);
  expect(chapter.warnings).toEqual([{ code: "chapter.unknownBlock", detail: "profecia" }]);
});

test("the file extension decides the kind of media", () => {
  const source = [
    "# T",
    '![Un faro](media/faro.png "La costa")',
    "![Humo](media/humo.gif)",
    "![Tormenta](media/tormenta.mp4)",
    "![Viento](media/viento.ogg)",
  ].join("\n\n");
  expect(blocks(source).map((b) => (b as Extract<Block, { type: "media" }>).media)).toEqual([
    { kind: "image", src: "media/faro.png", alt: "Un faro", caption: "La costa" },
    { kind: "image", src: "media/humo.gif", alt: "Humo", animated: true },
    { kind: "video", src: "media/tormenta.mp4", alt: "Tormenta" },
    { kind: "audio", src: "media/viento.ogg", alt: "Viento" },
  ]);
});

test("an image in the middle of a paragraph splits it", () => {
  expect(types("# T\n\nAntes ![x](media/a.png) después.")).toEqual(["paragraph", "media", "paragraph"]);
});

test("media without description warns, and remote media is not loaded", () => {
  const chapter = parseChapter("# T\n\n![](media/a.png)\n\n![Fuera](https://example.com/a.png)");
  expect(chapter.document.blocks.map((b) => b.type)).toEqual(["media"]);
  expect(chapter.warnings).toEqual([
    { code: "media.missingDescription", detail: "media/a.png" },
    { code: "media.remote", detail: "https://example.com/a.png" },
  ]);
});

test("encoded and escaping paths", () => {
  const chapter = parseChapter("# T\n\n![a](media/mi%20mapa.png)\n\n![b](../notas/secreto.png)");
  expect(chapter.document.blocks).toMatchObject([{ media: { src: "media/mi mapa.png" } }]);
  expect(chapter.warnings).toEqual([{ code: "media.outsideWork", detail: "../notas/secreto.png" }]);
});

test("gallery", () => {
  expect(blocks("# T\n\n:::gallery\n![a](media/a.png)\n![b](media/b.png)\n:::")).toMatchObject([
    { type: "gallery", items: [{ src: "media/a.png" }, { src: "media/b.png" }] },
  ]);
});

test("footnotes", () => {
  const { document } = parseChapter("# T\n\nEl eco[^1] suena.\n\n[^1]: Lo que deja la magia.");
  expect(document.blocks).toHaveLength(1);
  expect(document.blocks[0]).toMatchObject({
    content: [{ text: "El eco" }, { type: "footnoteRef", footnoteId: "1" }, { text: " suena." }],
  });
  expect(document.footnotes).toMatchObject([{ id: "1", blocks: [{ type: "paragraph" }] }]);
});

test("lists, quotes and tables", () => {
  expect(types("# T\n\n1. Uno\n2. Dos\n\n> Cita\n\n| A | B |\n|---|---|\n| 1 | 2 |")).toEqual([
    "list",
    "quote",
    "table",
  ]);
});

test("HTML is shown as text and never interpreted", () => {
  const chapter = parseChapter('# T\n\n<script>alert(1)</script>\n\nHola <b onclick="x()">tú</b>.');
  expect(chapter.document.blocks.every((b) => b.type === "paragraph")).toBe(true);
  expect(chapter.document.blocks.map(blockText)).toEqual([
    "<script>alert(1)</script>",
    'Hola <b onclick="x()">tú</b>.',
  ]);
});

test("dangerous links lose the address and keep the text", () => {
  expect(blocks("# T\n\n[pulsa](javascript:alert(1)) y [web](https://example.com)")[0]).toMatchObject({
    content: [{ text: "pulsa y " }, { text: "web", marks: [{ type: "link", href: "https://example.com" }] }],
  });
  expect(JSON.stringify(blocks("# T\n\n[a](javascript:alert(1))"))).not.toContain("javascript");
});

test("block ids are unique", () => {
  const ids = blocks("# T\n\nUno.\n\nDos.\n\n> Tres.").map((b) => b.id);
  expect(new Set(ids).size).toBe(ids.length);
});

test("no words are lost", () => {
  const body = "—¿Cuándo? —dijo ella—. Yo no la **esperaba** hoy, a las 10:30.\n\n***\n\nEl cartero.";
  expect(countWords(parseChapter(`# T\n\n${body}`).document)).toBe(14);
});

test("wide and plate say how big a picture is drawn", () => {
  expect(blocks("# T\n\n:::plate\n![a](media/a.png)\n:::")).toMatchObject([
    { type: "media", media: { src: "media/a.png", placement: "plate" } },
  ]);
  expect(blocks("# T\n\n:::wide\nAntes.\n\n![a](media/a.png)\n:::")).toMatchObject([
    { type: "paragraph" },
    { type: "media", media: { placement: "wide" } },
  ]);
});

test("the narrator is the one named in the first heading", () => {
  const narrator = (source: string) => narratorOf(parseChapter(source).document);
  expect(narrator("# T\n\n## POV: Inés\n\nTexto.")).toBe("Inés");
  expect(narrator("# T\n\n## Al llegar\n\n## POV: Inés")).toBeNull();
  expect(narrator("# T\n\nPOV: Inés")).toBeNull();
});

test("in a conversation each line is a message", () => {
  const source =
    "# T\n\n:::chat\n**Teo:** ¿Has visto el puerto?\n**Mirta:** No hay puerto,\nno hay nada.\n:::";
  const [chat] = blocks(source);
  expect(chat?.type === "callout" && chat.blocks.map(blockText)).toEqual([
    "Teo: ¿Has visto el puerto?",
    "Mirta: No hay puerto, no hay nada.",
  ]);
});
