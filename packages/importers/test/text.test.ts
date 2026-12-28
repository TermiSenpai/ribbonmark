import { type Block, blockText } from "@app/content";
import { describe, expect, test } from "vitest";
import { joinChapters, readText, splitByPattern } from "../src/index.ts";

const read = (source: string | Buffer, name = "el_faro.txt") => readText(Buffer.from(source as string), name);
const show = (blocks: readonly Block[]) =>
  blocks.map((block) => (block.type === "sceneBreak" ? "***" : blockText(block)));
const summary = (chapters: ReturnType<typeof read>["chapters"]) =>
  chapters.map(({ title, document }) => [title, show(document.blocks)]);
const textOf = (source: string) => read(source).chapters.flatMap(({ document }) => show(document.blocks));

describe("encoding", () => {
  test("UTF-8 with or without a mark, UTF-16 and the old one of Windows", () => {
    const text = "Mañana, el pingüino comió «piñón» en la estación — dijo él. ¿Cuándo volverá? Quizá.";
    const windows = Buffer.from(text.replace("—", "\x97"), "latin1");
    for (const source of [text, `\uFEFF${text}`]) expect(textOf(source)).toEqual([text]);
    expect(show(read(Buffer.from(`\uFEFF${text}`, "utf16le")).chapters[0]!.document.blocks)).toEqual([text]);
    expect(show(read(windows).chapters[0]!.document.blocks)).toEqual([text]);
  });

  test("something that is not text is refused", () => {
    const noise = Buffer.from(Array.from({ length: 4000 }, (_, index) => (index * 7919) % 256));
    expect(() => read(noise)).toThrow(expect.objectContaining({ code: "import.damaged" }));
  });
});

test("the name of a file is a title that can be read", () => {
  const titleOf = (name: string) => read("Texto.", name).work.title;
  expect(titleOf("cuentos/la-sal.txt")).toBe("La sal");
  expect(titleOf("el_faro_de-orsa.txt")).toBe("El faro de orsa");
  // Someone wrote these with care.
  expect(titleOf("El anti-héroe.txt")).toBe("El anti-héroe");
  expect(titleOf("iWork y yo.txt")).toBe("iWork y yo");
});

describe("paragraphs", () => {
  const long =
    "Aquella tarde la marea bajó tanto que las barcas quedaron tumbadas sobre la arena como animales cansados y nadie supo decir por qué.";

  test("one per line, with empty lines or without them", () => {
    expect(textOf(`${long}\n—Hola.\n—Adiós.\n${long}`)).toEqual([long, "—Hola.", "—Adiós.", long]);
    expect(textOf(`${long}\r\n\r\n—Hola.\r\n\r\n${long}`)).toEqual([long, "—Hola.", long]);
  });

  test("lines cut at a fixed width are joined again", () => {
    const words = `${long} ${long}`.split(" ");
    const cut = [""];
    for (const word of words) {
      if (cut.at(-1)!.length + word.length > 60) cut.push("");
      cut[cut.length - 1] = `${cut.at(-1)} ${word}`.trim();
    }
    const paragraph = cut.join("\n");
    expect(textOf(`${paragraph}\n\n${paragraph}\n\n—Hola.\n\n${paragraph}`)).toEqual([
      `${long} ${long}`,
      `${long} ${long}`,
      "—Hola.",
      `${long} ${long}`,
    ]);
    // Without empty lines, a paragraph starts with some spaces.
    expect(textOf(`    ${paragraph}\n    —Hola.\n    ${paragraph}`)).toEqual([
      `${long} ${long}`,
      "—Hola.",
      `${long} ${long}`,
    ]);
  });

  test("signs, or more space than usual, separate scenes", () => {
    expect(textOf(`${long}\n\n* * *\n\n${long}\n\n\n\n${long}\n\n${long}`)).toEqual([
      long,
      "***",
      long,
      "***",
      long,
      long,
    ]);
  });
});

describe("chapters", () => {
  const book = (titles: string[]) =>
    titles.map((title) => `${title}\n\nEra tarde.\n\nMuy tarde.`).join("\n\n");
  const body = ["Era tarde.", "Muy tarde."];

  test.each([
    [["Prólogo", "Capítulo 1", "CAPÍTULO II", "Capítulo tercero: La mar", "Epílogo"]],
    [["Chapter One", "Chapter 2 - The sea", "Chapter 3"]],
    [["1", "2", "3"]],
    [["I.", "II.", "III.", "IV."]],
  ])("found by themselves: %j", (titles) => {
    expect(summary(read(book(titles)).chapters)).toEqual(titles.map((title) => [title, body]));
  });

  test("a sentence that names a chapter is not a title", () => {
    const text =
      "Capítulo 1\n\nLeyó el capítulo 2 de un tirón.\n\nCapítulo 3 era su preferido, y lo sabía todo el pueblo desde siempre, claro.\n\nCapítulo 2\n\nFin.";
    expect(read(text).chapters.map(({ title }) => title)).toEqual(["Capítulo 1", "Capítulo 2"]);
  });

  test("the title can be in the next line", () => {
    expect(
      summary(read("Capítulo 1\n\nLa llave\n\nEra tarde.\n\nCapítulo 2\n\nEl pozo\n\nEra pronto.").chapters),
    ).toEqual([
      ["Capítulo 1: La llave", ["Era tarde."]],
      ["Capítulo 2: El pozo", ["Era pronto."]],
    ]);
  });

  test("the list of chapters at the start is not one chapter after another", () => {
    const list = "Capítulo 1\nCapítulo 2\n\n";
    expect(read(list + book(["Capítulo 1", "Capítulo 2"])).chapters).toHaveLength(2);
  });

  test("without chapters there is only one, with the name of the file as title of the work", () => {
    const work = read("Era tarde.");
    expect(work).toMatchObject({ format: "text", work: { title: "El faro" }, chapters: [{ title: null }] });
  });

  test("the language is told by its small words", () => {
    expect(
      read("The sea was calm and the men of the village were in the boats that they had.").work.language,
    ).toBe("en");
    expect(
      read("La mar estaba en calma y los hombres del pueblo no querían que se fuera.").work.language,
    ).toBe("es");
    expect(read("Hola.").work.language).toBeUndefined();
  });
});

describe("a pattern", () => {
  const source = read("Día 1\n\na\n\ndia 2: Lluvia\n\nb\n\nNoche\n\nc");

  test("makes the chapters again, whatever the accents and capitals", () => {
    expect(summary(splitByPattern(source.chapters, "Día {number}"))).toEqual([
      ["Día 1", ["a"]],
      ["dia 2: Lluvia", ["b", "Noche", "c"]],
    ]);
    expect(summary(splitByPattern(source.chapters, "Noche"))).toEqual([
      [null, ["Día 1", "a", "dia 2: Lluvia", "b"]],
      ["Noche", ["c"]],
    ]);
  });

  test("a title that was already found is one more line to look at", () => {
    const chapters = splitByPattern(source.chapters, "Día {number}");
    expect(summary(splitByPattern(chapters, "Noche"))[1]).toEqual(["Noche", ["c"]]);
    expect(summary(splitByPattern(chapters, "Nada {title}"))).toHaveLength(1);
  });

  test("it is text, and not an expression", () => {
    expect(splitByPattern(source.chapters, "(a+)+$ {number")).toHaveLength(1);
  });
});

test("joining chapters keeps the notes of each one", () => {
  const chapter = (text: string) => ({
    title: text,
    document: {
      version: 1 as const,
      blocks: [
        { id: "a", type: "paragraph" as const, content: [{ type: "footnoteRef" as const, footnoteId: "1" }] },
      ],
      footnotes: [
        {
          id: "1",
          blocks: [{ id: "b", type: "paragraph" as const, content: [{ type: "text" as const, text }] }],
        },
      ],
    },
  });
  const { title, document } = joinChapters([chapter("uno"), chapter("dos")]);
  expect(title).toBe("uno");
  expect(document.footnotes.map((note) => [note.id, ...show(note.blocks)])).toEqual([
    ["1", "uno"],
    ["1-2", "dos"],
  ]);
  expect(document.blocks.map((block) => block.type)).toEqual(["paragraph", "heading", "paragraph"]);
  expect(document.blocks[2]).toMatchObject({ content: [{ footnoteId: "1-2" }] });
  expect(new Set(document.blocks.map((block) => block.id)).size).toBe(3);
});
