import { type Block, blockText } from "@app/content";
import { expect, test } from "vitest";
import { openArchive, readDocx } from "../src/index.ts";
import { zip } from "./zip.ts";

const relationships = `<Relationships>
  <Relationship Id="r1" Type="http://x/image" Target="media/faro.png"/>
  <Relationship Id="r2" Type="http://x/hyperlink" Target="https://example.org/x" TargetMode="External"/>
  <Relationship Id="r3" Type="http://x/image" Target="https://example.org/a.png" TargetMode="External"/></Relationships>`;
const styles = `<w:styles>
  <w:style w:type="paragraph" w:styleId="Ttulo1"><w:name w:val="heading 1"/></w:style>
  <w:style w:type="paragraph" w:styleId="Mio"><w:name w:val="Mi título"/><w:basedOn w:val="Ttulo1"/></w:style>
  <w:style w:type="paragraph" w:styleId="Cita"><w:name w:val="Quote"/></w:style>
  <w:style w:type="character" w:styleId="Enfasis"><w:name w:val="Emphasis"/><w:rPr><w:i/></w:rPr></w:style></w:styles>`;
const numbering = `<w:numbering><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl>
  <w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:num w:numId="7"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
const footnotes = `<w:footnotes><w:footnote w:type="separator" w:id="0"><w:p/></w:footnote>
  <w:footnote w:id="2"><w:p><w:r><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> O casi.</w:t></w:r></w:p></w:footnote></w:footnotes>`;

const p = (content: string, properties = "") => `<w:p><w:pPr>${properties}</w:pPr>${content}</w:p>`;
const r = (text: string, properties = "") =>
  `<w:r><w:rPr>${properties}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
const docx = async (body: string, extra: Record<string, string> = {}) =>
  readDocx(
    await openArchive(
      await zip({
        "[Content_Types].xml": "<Types/>",
        "word/document.xml": `<?xml version="1.0"?><w:document><w:body>${body}</w:body></w:document>`,
        "word/_rels/document.xml.rels": relationships,
        "word/styles.xml": styles,
        "word/numbering.xml": numbering,
        "word/footnotes.xml": footnotes,
        "word/media/faro.png": "x",
        ...extra,
      }),
    ),
    "obra/mi_novela.docx",
  );
const show = (blocks: readonly Block[]) =>
  blocks.map((block) => (block.type === "paragraph" ? blockText(block) : [block.type, blockText(block)]));

test("chapters from its headings, also with a style of one's own, and its data", async () => {
  const title = '<w:pStyle w:val="Mio"/>';
  const work = await docx(
    p(r("Uno"), '<w:pStyle w:val="Ttulo1"/>') +
      p(r("a")) +
      p("") +
      p(r("***")) +
      p(r("b")) +
      p(r("Dos"), title) +
      p(r("c")),
    {
      "docProps/core.xml":
        "<cp:coreProperties><dc:title>El faro</dc:title><dc:creator>Nora Vidal</dc:creator></cp:coreProperties>",
    },
  );
  expect(work.work).toMatchObject({ title: "El faro", authors: ["Nora Vidal"] });
  expect(work.chapters.map(({ title: name, document }) => [name, show(document.blocks)])).toEqual([
    ["Uno", ["a", ["sceneBreak", ""], "b"]],
    ["Dos", ["c"]],
  ]);
  expect((await docx(p(r("a")))).work.title).toBe("Mi novela");
});

test("marks, links, notes, breaks and what was deleted while reviewing", async () => {
  const work = await docx(
    p(
      `${r("Era ")}${r("ta", "<w:i/>")}${r("rde", '<w:i w:val="1"/><w:b w:val="0"/>')}${r(" y ", '<w:rStyle w:val="Enfasis"/><w:i w:val="0"/>')}
       ${r("más", '<w:rStyle w:val="Enfasis"/><w:b/><w:u w:val="single"/>')}<w:hyperlink r:id="r2">${r("web")}</w:hyperlink>
       <w:r><w:footnoteReference w:id="2"/></w:r><w:r><w:br/><w:t>x</w:t><w:tab/><w:noBreakHyphen/></w:r><w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:t>2</w:t></w:r>
       <w:del><w:r><w:delText>no</w:delText></w:r></w:del><w:ins>${r("sí")}</w:ins>${r("oculto", "<w:vanish/>")}`,
    ),
  );
  const { blocks, footnotes: notes } = work.chapters[0]!.document;
  expect(blocks).toMatchObject([
    {
      type: "paragraph",
      content: [
        { text: "Era " },
        { text: "tarde", marks: [{ type: "italic" }] },
        { text: " y " },
        { text: "más", marks: [{ type: "bold" }, { type: "italic" }, { type: "underline" }] },
        { text: "web", marks: [{ type: "link", href: "https://example.org/x" }] },
        { type: "footnoteRef", footnoteId: "2" },
        { type: "break" },
        { text: "x \u2011" },
        { text: "2", marks: [{ type: "superscript" }] },
        { text: "sí" },
      ],
    },
  ]);
  expect(notes.map((note) => [note.id, show(note.blocks)])).toEqual([["2", ["O casi."]]]);
});

test("lists inside lists, quotes, tables and pictures", async () => {
  const item = (text: string, level: number) =>
    p(r(text), `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="7"/></w:numPr>`);
  const picture = (id: string) =>
    `<w:r><mc:AlternateContent><mc:Choice><w:drawing><wp:docPr descr="Un faro"/><a:blip r:embed="${id}"/></w:drawing></mc:Choice>
     <mc:Fallback><w:pict><v:imagedata r:id="${id}"/></w:pict></mc:Fallback></mc:AlternateContent></w:r>`;
  const cell = (text: string, span = "") => `<w:tc><w:tcPr>${span}</w:tcPr>${p(r(text))}</w:tc>`;
  const work = await docx(
    item("a", 0) +
      item("b", 1) +
      item("c", 0) +
      p(r("q"), '<w:pStyle w:val="Cita"/>') +
      p(r("r"), '<w:pStyle w:val="Cita"/>') +
      `<w:tbl><w:tr>${cell("1")}${cell("2")}</w:tr><w:tr>${cell("3", '<w:gridSpan w:val="2"/>')}</w:tr></w:tbl>` +
      p(r("antes") + picture("r1") + r("después")) +
      p(picture("r3")),
  );
  const { blocks } = work.chapters[0]!.document;
  expect(blocks).toMatchObject([
    {
      type: "list",
      ordered: true,
      items: [
        [{ type: "paragraph" }, { type: "list", ordered: false, items: [[{ type: "paragraph" }]] }],
        [{ type: "paragraph" }],
      ],
    },
    { type: "quote", blocks: [{ type: "paragraph" }, { type: "paragraph" }] },
    { type: "table", header: [[{ text: "1" }], [{ text: "2" }]], rows: [[[{ text: "3" }], []]] },
    { type: "paragraph", content: [{ text: "antes" }] },
    { type: "media", media: { kind: "image", src: "word/media/faro.png", alt: "Un faro" } },
    { type: "paragraph", content: [{ text: "después" }] },
  ]);
  expect(work.warnings).toEqual([{ code: "media.remote", detail: "https://example.org/a.png" }]);
});

test("a document without its text is damaged", async () => {
  await expect(readDocx(await openArchive(await zip({ "a.xml": "" })), "a.docx")).rejects.toMatchObject({
    code: "import.damaged",
  });
  await expect(docx("")).rejects.toMatchObject({ code: "import.nothing" });
});
