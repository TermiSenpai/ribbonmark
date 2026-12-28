import type { Block, Inline } from "@app/content";
import { describe, expect, test } from "vitest";
import { readHtml } from "../src/index.ts";

const files = new Set([
  "media/faro.png",
  "media/mar.mp4",
  "media/mar.jpg",
  "media/mar.vtt",
  "ola.mp3",
  "a.gif",
]);
const read = (html: string, css = "") =>
  readHtml(css ? `<style>${css}</style>${html}` : html, {
    path: "texto/uno.html",
    has: (path) => files.has(path),
  });

const plain = (content: readonly Inline[]) =>
  content.map((item) => {
    if (item.type === "break") return "|";
    if (item.type === "footnoteRef") return `^${item.footnoteId}`;
    const marks = (item.marks ?? []).map((mark) =>
      "href" in mark ? mark.href : "lang" in mark ? mark.lang : mark.type,
    );
    return marks.length > 0 ? `<${marks.join(",")}:${item.text}>` : item.text;
  });
const show = (blocks: readonly Block[]): unknown[] =>
  blocks.map((block) => {
    switch (block.type) {
      case "paragraph":
        return plain(block.content).join("");
      case "heading":
        return `${"#".repeat(block.level)} ${plain(block.content).join("")}`;
      case "verse":
        return { verse: plain(block.content).join("") };
      case "quote":
        return { quote: show(block.blocks) };
      case "callout":
        return { [block.kind]: show(block.blocks), title: block.title };
      case "list":
        return { [block.ordered ? "ol" : "ul"]: block.items.map(show), start: block.start };
      case "table":
        return { table: [block.header, ...block.rows].map((row) => row.map((cell) => plain(cell).join(""))) };
      case "media":
        return block.media;
      case "gallery":
        return { gallery: block.items };
      case "code":
        return { code: block.text };
      default:
        return block.type;
    }
  });
const blocksOf = (html: string, css?: string) => show(read(html, css).document.blocks);

describe("text", () => {
  test("paragraphs, whatever wraps them, with their spaces folded", () => {
    expect(
      blocksOf(
        "<div><section>\n <p>Uno\n   dos </p><p> tres</p></section>suelto <b>y</b> más<div>otro</div></div>",
      ),
    ).toEqual(["Uno dos", "tres", "suelto <bold:y> más", "otro"]);
  });

  test("the first h1 is the title, and the rest of headings go down", () => {
    const { title, document } = read("<h1>El  faro</h1><h2>Uno</h2><h3>Dos</h3><h6>Tres</h6><h1>Otro</h1>");
    expect(title).toBe("El faro");
    expect(show(document.blocks)).toEqual(["## Uno", "### Dos", "#### Tres", "## Otro"]);
  });

  test("the title of the page is the title when there is no heading", () => {
    expect(read("<title>Las doce</title><p>Hola</p>").title).toBe("Las doce");
  });

  test("marks from tags, styles and classes", () => {
    expect(
      blocksOf(
        `<p><i>a<b>b</b></i> <span class="it">c</span> <span style="font-weight:700">d</span> <em class="no">e</em>
         <a href="https://example.org/x">f</a> <a href="#g">g</a> <a href="javascript:alert(1)">h</a> x<sup>2</sup>
         <u>i</u> <del>j</del> <code>k</code> <span lang="en">l</span></p>`,
        ".it { font-style: italic } em.no{font-style:normal} @media print { .it { font-weight: bold } }",
      ),
    ).toEqual([
      "<italic:a><italic,bold:b> <italic:c> <bold:d> e <https://example.org/x:f> g h x<superscript:2> <underline:i> <strike:j> <code:k> <en:l>",
    ]);
  });

  test("the language of the whole text is not a mark", () => {
    expect(
      blocksOf(
        '<html lang="es"><body lang="es-ES"><p lang="es">Hola <i lang="en">there</i></p></body></html>',
      ),
    ).toEqual(["Hola <en,italic:there>"]);
  });

  test("one line break stays and two of them are a new paragraph", () => {
    expect(blocksOf("<p>a<br>b<br><br>c<br/></p>")).toEqual(["a|b", "c"]);
  });

  test("lines of symbols and rules are scene breaks", () => {
    expect(blocksOf("<p>a</p><p>* * *</p><p>b</p><hr><p>⁂</p><p>—</p><p>c</p>")).toEqual([
      "a",
      "sceneBreak",
      "b",
      "sceneBreak",
      "—",
      "c",
    ]);
  });

  test("a few empty paragraphs separate scenes; many are only space", () => {
    const paragraphs = Array.from({ length: 12 }, (_, index) => `<p>${index}</p>`);
    const few = [...paragraphs.slice(0, 6), "<p>&nbsp;</p>", ...paragraphs.slice(6)].join("");
    expect(blocksOf(few)[6]).toBe("sceneBreak");
    expect(blocksOf(paragraphs.join("<p>&nbsp;</p>"))).toHaveLength(12);
  });

  test("lists, quotes, tables, code and folded texts", () => {
    expect(
      blocksOf(`<ol start="3"><li>a<ul><li>b</li></ul></li><li><p>c</p></li></ol><blockquote>d</blockquote>
        <table><tr><th>e</th><th colspan="2">f</th></tr><tr><td>g</td><td><p>h</p><p>i</p></td><td>j</td></tr></table>
        <pre>  k\n l</pre><details><summary>m</summary>n</details><dl><dt>o</dt><dd>p</dd></dl>`),
    ).toEqual([
      { ol: [["a", { ul: [["b"]], start: undefined }], ["c"]], start: 3 },
      { quote: ["d"] },
      {
        table: [
          ["e", "f", ""],
          ["g", "h|i", "j"],
        ],
      },
      { code: "  k\n l" },
      { details: ["n"], title: "m" },
      "<bold:o>",
      "p",
    ]);
  });

  test("a table of one column only places its content", () => {
    expect(blocksOf("<table><tr><td><p>a</p><p>b</p></td></tr></table>")).toEqual(["a", "b"]);
  });

  test("hidden content is left out, and the reading of ideograms stays", () => {
    expect(
      blocksOf(
        '<p>a<span style="display: none">b</span><span class="x">c</span></p><ruby>漢<rp>(</rp><rt>kan</rt></ruby>',
        ".x{display:none}",
      ),
    ).toEqual(["a", "漢(kan)"]);
  });
});

describe("media", () => {
  test("pictures with the text of their figure", () => {
    expect(
      blocksOf(`<p>a <img src="../media/faro.png" alt="Un faro"> b</p>
        <figure><img src="../media/faro.png"><figcaption>De <i>noche</i></figcaption></figure>
        <figure><img src="../media/faro.png" alt="1"><img src="../a.gif" alt="2"></figure>
        <svg><image xlink:href="../media/faro.png"/></svg>`),
    ).toEqual([
      "a",
      { kind: "image", src: "media/faro.png", alt: "Un faro" },
      "b",
      { kind: "image", src: "media/faro.png", alt: "", caption: "De noche" },
      {
        gallery: [
          { kind: "image", src: "media/faro.png", alt: "1" },
          { kind: "image", src: "a.gif", alt: "2", animated: true },
        ],
      },
      { kind: "image", src: "media/faro.png", alt: "" },
    ]);
  });

  test("video with its still and captions, and audio", () => {
    expect(
      blocksOf(`<video poster="../media/mar.jpg"><source src="x.avi"><source src="../media/mar.mp4">
        <track kind="captions" src="../media/mar.vtt">No se ve</video><audio src="../ola.mp3">No suena</audio>`),
    ).toEqual([
      { kind: "video", src: "media/mar.mp4", alt: "", poster: "media/mar.jpg", captions: "media/mar.vtt" },
      { kind: "audio", src: "ola.mp3", alt: "" },
    ]);
  });

  test("what is on another site or missing is not loaded, and it says so", () => {
    const { document, warnings } = read(
      '<img src="https://example.org/a.png"><img src="no.png"><img src="../../../etc/passwd.png"><img src="data:image/svg+xml,AA">',
    );
    expect(document.blocks).toEqual([]);
    expect(warnings.map(({ code, detail }) => [code, detail])).toEqual([
      ["media.remote", "https://example.org/a.png"],
      ["media.notFound", "texto/no.png"],
      ["media.outsideWork", "../../../etc/passwd.png"],
      ["media.unknownType", "data:image/svg+xml"],
      ["chapter.missingTitle", undefined],
      ["chapter.empty", undefined],
    ]);
  });
});

test("a picture written inside the page becomes a file", () => {
  const { document, embedded } = read('<img alt="a" src="data:image/png;base64,aG9sYQ==">');
  expect(document.blocks).toMatchObject([{ media: { kind: "image", src: "embedded/1.png" } }]);
  expect(embedded.get("embedded/1.png")?.toString()).toBe("hola");
});

test("the letter that opens a chapter as a picture is a letter", () => {
  expect(blocksOf('<p><img src="../media/faro.png" alt="E">rase una vez</p>')).toEqual(["Erase una vez"]);
});

describe("notes", () => {
  test("a call and its note, with or without marks for them", () => {
    const { document } =
      read(`<p>Uno<a epub:type="noteref" href="#n1">1</a> y dos<sup><a id="r2" href="#n2">2</a></sup>.</p>
      <aside epub:type="footnote" id="n1"><p>Primera</p></aside>
      <p id="n2"><a href="#r2">2</a>. Segunda <a href="#r2">↩</a></p>`);
    expect(show(document.blocks)).toEqual(["Uno^n1 y dos^n2."]);
    expect(document.footnotes.map(({ id, blocks }) => [id, show(blocks)])).toEqual([
      ["n1", ["Primera"]],
      ["n2", ["Segunda"]],
    ]);
  });

  test("a number that leads to another part is not a note", () => {
    const { document } = read('<p><a href="#c1">1</a></p><h2 id="c1">1. La mar</h2><p>Hola</p>');
    expect(show(document.blocks)).toEqual(["1", "## 1. La mar", "Hola"]);
    expect(document.footnotes).toEqual([]);
  });
});

describe("safety", () => {
  test("nothing that runs or that comes from outside gets in", () => {
    const { document, warnings } = read(
      `<p onclick="x()">a</p><script>x()</script><iframe src="https://example.org"></iframe><object data="x"></object>
       <form><input value="b"><button>c</button></form><noscript>d</noscript>`,
    );
    expect(show(document.blocks)).toEqual(["a", "d"]);
    expect(warnings.map(({ code }) => code)).toEqual([
      "html.embedded",
      "html.embedded",
      "chapter.missingTitle",
    ]);
  });

  test("a page nested without end is read, not a crash", () => {
    const deep = (tag: string) => `${`<${tag}>`.repeat(15_000)}hola${`</${tag}>`.repeat(15_000)}`;
    for (const tag of ["div", "blockquote", "i", "span", "ul><li"]) {
      expect(JSON.stringify(read(deep(tag)).document)).toContain("hola");
    }
  });
});
