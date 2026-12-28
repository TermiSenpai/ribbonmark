// @vitest-environment jsdom
import { expect, test } from "vitest";
import {
  insertBlock,
  insertFootnote,
  insertTable,
  moveBlock,
  setLink,
  setTextType,
  toggleCallout,
  toggleList,
  toggleQuote,
} from "../src/commands.ts";
import { openEditor, p } from "./type.ts";

test("signs at the start of a line turn it into another kind of block", () => {
  expect(openEditor().type("## Título").shape()).toEqual([["h2", "Título"]]);
  expect(openEditor().type("### Título").shape()).toEqual([["h3", "Título"]]);
  expect(openEditor().type("> Cita").shape()).toEqual([["quote", "Cita"]]);
  expect(openEditor().type("- Uno").shape()).toEqual([["ul", ["Uno"]]]);
  expect(openEditor().type("3. Tres").blocks()).toMatchObject([{ type: "list", ordered: true, start: 3 }]);
  expect(openEditor().type("***").shape()).toEqual([["sceneBreak"], ""]);
  expect(openEditor().type("---").shape()).toEqual([["sceneBreak"], ""]);
  expect(openEditor().type("``` a = 1").shape()).toEqual([["code", "a = 1"]]);
});

test("a block that changes kind keeps its id", () => {
  const editor = openEditor({ blocks: [p("a", "Uno")] })
    .at("a")
    .type("## ");
  expect(editor.blocks()).toMatchObject([{ id: "a", type: "heading" }]);
  editor.run(setTextType("verse"));
  expect(editor.blocks()).toMatchObject([{ id: "a", type: "verse" }]);
  editor.press("Backspace");
  expect(editor.blocks()).toMatchObject([{ id: "a", type: "paragraph" }]);
});

test("signs around some words give them their format", () => {
  expect(openEditor().type("Es **muy** tarde").shape()).toEqual(["Es <bold>muy</> tarde"]);
  expect(openEditor().type("Es *muy* tarde").shape()).toEqual(["Es <italic>muy</> tarde"]);
  expect(openEditor().type("Es ~~muy~~ tarde").shape()).toEqual(["Es <strike>muy</> tarde"]);
  expect(openEditor().type("2 * 3 * 4 y snake_case_name").shape()).toEqual(["2 * 3 * 4 y snake_case_name"]);
});

test("dialogue dashes and quotation marks come out right", () => {
  expect(openEditor().type("--Hola --dijo--. <<Bien>>").shape()).toEqual(["—Hola —dijo—. «Bien»"]);
});

test("Backspace gives back what was typed when the change was not wanted", () => {
  expect(openEditor().type("--").press("Backspace").shape()).toEqual(["--"]);
});

test("Enter starts a new line in verse and code, and twice leaves them", () => {
  const verse = openEditor({ blocks: [{ id: "v", type: "verse", content: [] }] }).at("v");
  verse.type("Uno").press("Enter").type("Dos").press("Enter").press("Enter").type("Fuera");
  expect(verse.shape()).toEqual([["verse", "Uno/Dos"], "Fuera"]);
  const code = openEditor({ blocks: [{ id: "c", type: "code", text: "" }] }).at("c");
  code.type("a").press("Enter").type("b").press("Enter").press("Enter").type("Fuera");
  expect(code.shape()).toEqual([["code", "a\nb"], "Fuera"]);
});

test("Enter in an empty line leaves a list and a quote", () => {
  const list = openEditor().type("- Uno").press("Enter").press("Enter").type("Fuera");
  expect(list.shape()).toEqual([["ul", ["Uno"]], "Fuera"]);
  const quote = openEditor().type("> Uno").press("Enter").press("Enter").type("Fuera");
  expect(quote.shape()).toEqual([["quote", "Uno"], "Fuera"]);
});

test("Enter after a heading goes on with a paragraph", () => {
  expect(openEditor().type("## Uno").press("Enter").type("Dos").shape()).toEqual([["h2", "Uno"], "Dos"]);
});

test("quotes, letters and lists are put on and taken off the chosen paragraphs", () => {
  const editor = openEditor({ blocks: [p("a", "Uno"), p("b", "Dos")] });
  editor.select("a", 0, 7);
  editor.run(toggleQuote);
  expect(editor.shape()).toEqual([["quote", "Uno", "Dos"]]);
  editor.run(toggleQuote);
  expect(editor.shape()).toEqual(["Uno", "Dos"]);
  editor.run(toggleCallout("letter"));
  expect(editor.shape()).toEqual([["letter", "Uno", "Dos"]]);
  editor.run(toggleCallout("chat"));
  expect(editor.shape()).toEqual([["chat", "Uno", "Dos"]]);
  editor.run(toggleCallout("chat"));
  editor.run(toggleList(false));
  expect(editor.shape()).toEqual([["ul", ["Uno"], ["Dos"]]]);
  editor.run(toggleList(true));
  expect(editor.shape()).toEqual([["ol", ["Uno"], ["Dos"]]]);
  editor.run(toggleList(true));
  expect(editor.shape()).toEqual(["Uno", "Dos"]);
  expect(editor.blocks().map((block) => block.id)).toEqual(["a", "b"]);
});

test("a new block takes the place of an empty line and leaves where to go on writing", () => {
  const editor = openEditor({ blocks: [p("a", "Uno"), p("b", "")] }).at("b");
  editor.run(insertBlock({ type: "media", media: { kind: "image", src: "x", alt: "" } }));
  expect(editor.shape()).toEqual(["Uno", ["media"], ""]);
  editor.at("a", 2);
  editor.run(insertBlock({ type: "sceneBreak" }));
  expect(editor.shape()).toEqual(["Uno", ["sceneBreak"], ["media"], ""]);
});

test("a footnote is written right after calling it", () => {
  const editor = openEditor({ blocks: [p("a", "Uno")] }).at("a", 3);
  editor.run(insertFootnote(() => "f"));
  editor.type("La nota");
  expect(editor.shape()).toEqual(["Uno†"]);
  expect(editor.document().footnotes).toMatchObject([
    { id: "f", blocks: [{ type: "paragraph", content: [{ type: "text", text: "La nota" }] }] },
  ]);
});

test("a table starts with its heading, ready to write", () => {
  const editor = openEditor();
  editor.run(insertTable(2, 2));
  editor.type("Día").press("Tab").type("Hora").press("Tab").type("1");
  expect(editor.shape()).toEqual([["table", ["Día", "Hora"], ["1", ""]], ""]);
});

test("a block goes up and down with the keyboard", () => {
  const editor = openEditor({ blocks: [p("a", "Uno"), p("b", "Dos"), p("c", "Tres")] }).at("c", 1);
  editor.run(moveBlock(-1));
  expect(editor.shape()).toEqual(["Uno", "Tres", "Dos"]);
  editor.type("!");
  expect(editor.shape()).toEqual(["Uno", "T!res", "Dos"]);
  editor.run(moveBlock(-1));
  expect(editor.run(moveBlock(-1))).toBe(false);
  expect(editor.blocks().map((block) => block.id)).toEqual(["c", "a", "b"]);
});

test("a link takes the chosen words, and only addresses that are safe to follow", () => {
  const editor = openEditor({ blocks: [p("a", "Ver mapa")] }).select("a", 4, 8);
  expect(editor.run(setLink("javascript:alert(1)"))).toBe(false);
  editor.run(setLink("example.org/mapa"));
  expect(editor.blocks()).toMatchObject([
    {
      content: [
        { text: "Ver " },
        { text: "mapa", marks: [{ type: "link", href: "https://example.org/mapa" }] },
      ],
    },
  ]);
  editor.at("a", 6);
  editor.run(setLink(null));
  expect(editor.shape()).toEqual(["Ver mapa"]);
});
