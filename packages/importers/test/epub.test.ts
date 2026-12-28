import { blockText, documentMedia } from "@app/content";
import { expect, test } from "vitest";
import { openArchive, readEpub } from "../src/index.ts";
import { zip } from "./zip.ts";

const container = `<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OPS/libro.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`;

type Book = {
  metadata?: string;
  items: string[];
  spine: string[];
  toc?: string;
  files: Record<string, string>;
};

/** `items` are "id href type properties"; the pages of `files` are only their body. */
const epub = async ({ metadata = "", items, spine, toc = "", files }: Book) =>
  openArchive(
    await zip({
      mimetype: "application/epub+zip",
      "META-INF/container.xml": container,
      "OPS/libro.opf": `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0">
        <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">${metadata}</metadata>
        <manifest>${items
          .map((item) => {
            const [id, href, type, properties] = item.split(" ");
            return `<item id="${id}" href="${href}" media-type="${type}" ${properties ? `properties="${properties}"` : ""}/>`;
          })
          .join("")}</manifest>
        <spine ${toc}>${spine.map((id) => `<itemref idref="${id}"/>`).join("")}</spine></package>`,
      ...Object.fromEntries(
        Object.entries(files).map(([name, text]) => [
          name.startsWith("META-INF") ? name : `OPS/${name}`,
          name.endsWith(".xhtml")
            ? `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Libro</title>
               <link rel="stylesheet" href="e.css"/></head><body>${text}</body></html>`
            : text,
        ]),
      ),
    }),
  );
const xhtml = "application/xhtml+xml";
const read = async (book: Book) => readEpub(await epub(book));
const summary = ({ chapters }: Awaited<ReturnType<typeof readEpub>>) =>
  chapters.map(({ title, document }) => [title, document.blocks.map(blockText)]);
const long = (text: string) => `${text}${" y siguió el camino".repeat(150)}`;

test("an EPUB 3 with its data, cover, contents, styles and notes", async () => {
  const work = await read({
    metadata: `<dc:title>El faro</dc:title><dc:creator id="a">Nora Vidal</dc:creator><dc:creator id="t">Luis Paz</dc:creator>
      <meta refines="#a" property="role">aut</meta><meta refines="#t" property="role">trl</meta><dc:language>es-ES</dc:language>
      <dc:description>&lt;p&gt;Una &lt;b&gt;luz&lt;/b&gt;.&lt;/p&gt;&lt;p&gt;Otra.&lt;/p&gt;</dc:description><dc:subject>Misterio</dc:subject>
      <dc:date>2019-04-02</dc:date><meta property="belongs-to-collection" id="s">Costa</meta><meta refines="#s" property="group-position">2</meta>`,
    items: [
      `nav nav.xhtml ${xhtml} nav`,
      "cover img/c.jpg image/jpeg cover-image",
      `p portada.xhtml ${xhtml}`,
      `d dedicatoria.xhtml ${xhtml}`,
      `c1 uno.xhtml ${xhtml}`,
      `c1b uno-b.xhtml ${xhtml}`,
      `c2 dos.xhtml ${xhtml}`,
      `n notas.xhtml ${xhtml}`,
    ],
    spine: ["p", "nav", "d", "c1", "c1b", "c2", "n"],
    files: {
      "nav.xhtml": `<nav epub:type="toc"><ol><li><a href="uno.xhtml">Capítulo 1: La luz</a></li>
        <li><a href="dos.xhtml#x">Capítulo 2</a></li></ol></nav><nav epub:type="landmarks"><ol><li><a href="d.xhtml">z</a></li></ol></nav>`,
      "e.css": ".cursiva { font-style: italic }",
      "portada.xhtml": '<img src="img/c.jpg"/>',
      "dedicatoria.xhtml": "<p>A Mar</p>",
      "uno.xhtml": `<h1>Capítulo 1</h1><h2>La luz</h2><p>Era <span class="cursiva">tarde</span><a href="notas.xhtml#n1">1</a>.</p>`,
      "uno-b.xhtml": '<p>Y más.</p><img src="img/mapa.png" alt="Mapa"/>',
      "dos.xhtml": '<h1 id="x">Capítulo 2</h1><p>Fin.</p>',
      "notas.xhtml": '<h1>Notas</h1><p id="n1"><a href="uno.xhtml#r">1</a>. O casi.</p>',
      "img/c.jpg": "c",
      "img/mapa.png": "m",
    },
  });
  expect(work.format).toBe("epub");
  expect(work.work).toEqual({
    title: "El faro",
    authors: ["Nora Vidal"],
    language: "es",
    synopsis: "Una luz.\n\nOtra.",
    tags: ["Misterio"],
    year: 2019,
    series: "Costa",
    seriesNumber: 2,
  });
  expect(work.cover).toBe("OPS/img/c.jpg");
  expect(summary(work)).toEqual([
    [null, ["A Mar"]],
    ["Capítulo 1: La luz", ["Era tarde.", "Y más.", ""]],
    ["Capítulo 2", ["Fin."]],
  ]);
  const [, first] = work.chapters;
  expect(first!.document.blocks[0]).toMatchObject({
    content: [
      { text: "Era " },
      { text: "tarde", marks: [{ type: "italic" }] },
      { type: "footnoteRef", footnoteId: "n1" },
      { text: "." },
    ],
  });
  expect(first!.document.blocks[2]).toMatchObject({ media: { src: "OPS/img/mapa.png", alt: "Mapa" } });
  expect(first!.document.footnotes.map((note) => note.blocks.map(blockText))).toEqual([["O casi."]]);
  expect(work.warnings).toEqual([]);
});

const ncx = (points: string) =>
  `<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap>${points}</navMap></ncx>`;
const point = (label: string, src: string, inside = "") =>
  `<navPoint><navLabel><text>${label}</text></navLabel><content src="${src}"/>${inside}</navPoint>`;

test("an EPUB 2 with everything in one page, split by its contents, and parts that open the next chapter", async () => {
  const work = await read({
    metadata: '<dc:title>Mar</dc:title><meta name="cover" content="c"/>',
    items: [
      "ncx toc.ncx application/x-dtbncx+xml",
      "c c.jpg image/jpeg",
      `t todo.xhtml ${xhtml}`,
      `z fin.xhtml ${xhtml}`,
    ],
    spine: ["t", "z"],
    toc: 'toc="ncx"',
    files: {
      "c.jpg": "c",
      "toc.ncx": ncx(
        point(
          "Primera parte",
          "todo.xhtml#p1",
          point("Uno", "todo.xhtml#c1") + point("Dos", "todo.xhtml#c2"),
        ) + point("Fin", "fin.xhtml"),
      ),
      "todo.xhtml": `<h1 id="p1">Primera parte</h1><h2><a id="c1"/>Uno</h2><p>${long("a")}</p>
        <div><h2 id="c2">Dos</h2><p>${long("b")}</p></div>`,
      "fin.xhtml": "<p>c</p>",
    },
  });
  expect(work.cover).toBe("OPS/c.jpg");
  expect(summary(work)).toEqual([
    ["Uno", ["Primera parte", long("a")]],
    ["Dos", [long("b")]],
    ["Fin", ["c"]],
  ]);
});

test("the sections of a chapter are not chapters", async () => {
  const work = await read({
    items: [`n nav.xhtml ${xhtml} nav`, `a a.xhtml ${xhtml}`, `b b.xhtml ${xhtml}`],
    spine: ["a", "b"],
    files: {
      "nav.xhtml": `<nav epub:type="toc"><ol><li><a href="a.xhtml">A</a><ol><li><a href="a.xhtml#1">A1</a></li><li><a href="a.xhtml#2">A2</a></li></ol></li>
        <li><a href="b.xhtml">B</a></li></ol></nav>`,
      "a.xhtml": '<h1>A</h1><h2 id="1">A1</h2><p>x</p><h2 id="2">A2</h2><p>y</p>',
      "b.xhtml": "<h1>B</h1><p>z</p>",
    },
  });
  expect(summary(work)).toEqual([
    ["A", ["A1", "x", "A2", "y"]],
    ["B", ["z"]],
  ]);
});

test("without contents, every page is a chapter with the title of its heading", async () => {
  const work = await read({
    items: [`a a.xhtml ${xhtml}`, `b b.xhtml ${xhtml}`],
    spine: ["a", "b", "falta"],
    files: { "a.xhtml": "<h2>Uno</h2><p>x</p>", "b.xhtml": "<p>y</p>" },
  });
  expect(summary(work)).toEqual([
    ["Uno", ["x"]],
    [null, ["y"]],
  ]);
});

test("a protected book is refused, and one that only hides its fonts is not", async () => {
  const book = (algorithm: string): Book => ({
    items: [`a a.xhtml ${xhtml}`],
    spine: ["a"],
    files: {
      "a.xhtml": "<p>x</p>",
      "META-INF/encryption.xml": `<encryption><enc:EncryptedData xmlns:enc="http://www.w3.org/2001/04/xmlenc#">
        <enc:EncryptionMethod Algorithm="${algorithm}"/><enc:CipherData><enc:CipherReference URI="OPS/f.otf"/></enc:CipherData></enc:EncryptedData></encryption>`,
    },
  });
  await expect(read(book("http://www.w3.org/2001/04/xmlenc#aes128-cbc"))).rejects.toMatchObject({
    code: "import.protected",
  });
  expect((await read(book("http://www.idpf.org/2008/embedding"))).chapters).toHaveLength(1);
});

test("a book of drawn pages comes with a warning", async () => {
  const work = await read({
    metadata: '<meta property="rendition:layout">pre-paginated</meta>',
    items: [`a a.xhtml ${xhtml}`],
    spine: ["a"],
    files: { "a.xhtml": "<p>x</p>" },
  });
  expect(work.warnings).toEqual([{ code: "epub.fixedLayout" }]);
});

/** A book whose pages are only a picture each, some of them drawn as Kindle and Kobo want them. */
const drawnBook = (changes: Partial<Book> = {}): Book => {
  const numbers = [1, 2, 3, 4];
  return {
    items: [
      ...numbers.flatMap((page) => [`p${page} ${page}.xhtml ${xhtml}`, `i${page} ${page}.jpg image/jpeg`]),
      "cover 1.jpg image/jpeg cover-image",
    ],
    spine: numbers.map((page) => `p${page}`),
    toc: 'page-progression-direction="rtl"',
    files: Object.fromEntries(
      numbers.flatMap((page) => [
        [`${page}.jpg`, "x"],
        [
          `${page}.xhtml`,
          page % 2
            ? `<div><img src="${page}.jpg" alt=""/></div>`
            : `<svg viewBox="0 0 9 9"><image width="9" height="9" xlink:href="${page}.jpg"/></svg>`,
        ],
      ]),
    ),
    ...changes,
  };
};
const pictures = ({ chapters }: Awaited<ReturnType<typeof readEpub>>) =>
  chapters.map(({ title, document }) => [title, ...documentMedia(document).map(({ src }) => src)]);
const fixed = '<meta property="rendition:layout">pre-paginated</meta>';

test("a book of drawn pages is a comic, with its cover and its direction", async () => {
  const work = await read(drawnBook({ metadata: fixed }));
  expect(pictures(work)).toEqual([[null, "OPS/1.jpg", "OPS/2.jpg", "OPS/3.jpg", "OPS/4.jpg"]]);
  expect(work.work).toMatchObject({ kind: "manga", readingProfile: "paged", readingDirection: "rtl" });
  expect(work.warnings).toEqual([]);
  const western = await read(drawnBook({ metadata: fixed, toc: "" }));
  expect(western.work).toMatchObject({ kind: "comic", readingDirection: "ltr" });
});

test("the contents of a book of drawn pages say its chapters", async () => {
  const book = drawnBook({ metadata: fixed });
  book.items.push(`nav nav.xhtml ${xhtml} nav`);
  book.files["nav.xhtml"] =
    '<nav epub:type="toc"><ol><li><a href="2.xhtml">Uno</a></li><li><a href="4.xhtml">Dos</a></li></ol></nav>';
  expect(pictures(await read(book))).toEqual([
    [null, "OPS/1.jpg"],
    ["Uno", "OPS/2.jpg", "OPS/3.jpg"],
    ["Dos", "OPS/4.jpg"],
  ]);
});

test("a damaged or hostile book does not break anything", async () => {
  const archive = await openArchive(await zip({ mimetype: "application/epub+zip" }));
  await expect(readEpub(archive)).rejects.toMatchObject({ code: "import.damaged" });
  await expect(read({ items: [], spine: [], files: {} })).rejects.toMatchObject({ code: "import.nothing" });
  const laughs = `<!DOCTYPE x [<!ENTITY a "ja"><!ENTITY b "&a;&a;&a;&a;"><!ENTITY f SYSTEM "file:///etc/passwd">]>`;
  const work = await read({
    metadata: `<dc:title>${laughs}&b;&f;</dc:title>`,
    items: [`a a.xhtml ${xhtml}`],
    spine: ["a"],
    files: { "a.xhtml": `${laughs}<p>&b;</p>` },
  });
  expect(JSON.stringify(work)).not.toContain("jaja");
});
