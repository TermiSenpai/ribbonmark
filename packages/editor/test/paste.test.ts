// @vitest-environment jsdom
import { expect, test } from "vitest";
import { openEditor, p } from "./type.ts";

test("text copied from Word comes without its rubbish", () => {
  const editor =
    openEditor().paste(`<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><style>p{color:red}</style></head><body>
    <!--StartFragment-->
    <h1 style='margin:0'><span lang=ES style='font-size:20.0pt'>La casa<o:p></o:p></span></h1>
    <p class=MsoNormal><span lang=ES style='color:black'>Era <b>muy</b>
    <i style='mso-bidi-font-style:normal'>tarde</i>.<o:p></o:p></span></p>
    <p class=MsoNormal><span lang=ES><o:p>&nbsp;</o:p></span></p>
    <p class=MsoListParagraphCxSpFirst style='text-indent:-18.0pt;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span><![endif]>Uno<o:p></o:p></p>
    <p class=MsoListParagraphCxSpLast style='text-indent:-18.0pt;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='mso-list:Ignore'>·<span>&nbsp;&nbsp; </span></span><![endif]>Dos<o:p></o:p></p>
    <!--EndFragment--></body></html>`);
  expect(editor.shape()).toEqual([
    ["h2", "La casa"],
    "Era <bold>muy</> <italic>tarde</>.",
    ["ul", ["Uno"], ["Dos"]],
  ]);
});

test("text copied from Google Docs keeps its format and nothing else", () => {
  const editor = openEditor().paste(
    `<meta charset='utf-8'><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr"><span style="font-size:11pt;font-weight:400;font-style:normal">Era </span><span style="font-weight:700;font-style:normal">muy</span><span style="font-weight:400;font-style:italic"> tarde</span></p><br><p dir="ltr"><span style="font-weight:400">Fin</span></p></b><br class="Apple-interchange-newline">`,
  );
  expect(editor.shape()).toEqual(["Era <bold>muy</><italic> tarde</>", "Fin"]);
});

test("pictures of other pages, scripts and unsafe links stay out", () => {
  const editor = openEditor().paste(
    `<p>Uno <a href="javascript:alert(1)">dos</a><script>alert(1)</script><img src="https://example.org/x.png" onerror="alert(1)"></p>`,
  );
  expect(editor.shape()).toEqual(["Uno dos"]);
});

test("a forged block in the clipboard is not taken as one of ours", () => {
  const editor = openEditor().paste(`<div data-media='{"kind":"image"}'>Uno</div>`);
  expect(editor.shape()).toEqual(["Uno"]);
});

test("a table with joined cells comes out whole", () => {
  const editor = openEditor().paste(
    "<table><tr><th colspan=2>Días</th></tr><tr><td><p>Lunes</p></td><td>Martes</td></tr></table>",
  );
  expect(editor.shape()[0]).toEqual(["table", ["Días", ""], ["Lunes", "Martes"]]);
});

test("a copied paragraph pasted elsewhere gets its own id", () => {
  const editor = openEditor({ blocks: [p("a", "Uno"), p("b", "")] }).at("b");
  editor.paste('<p data-id="a">Uno</p>');
  const ids = editor.blocks().map((block) => block.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids[0]).toBe("a");
});
