import { type ContentDocument, documentSchema } from "@app/content";
import { expect, test } from "vitest";
import { pairChapters } from "../src/importing/pairing.ts";

const text = (title: string | null, ...paragraphs: string[]) => ({
  title,
  document: documentSchema.parse({
    version: 1,
    blocks: paragraphs.map((content, index) => ({
      id: `b${index}`,
      type: "paragraph",
      content: [{ type: "text", text: content }],
    })),
    footnotes: [],
  }) as ContentDocument,
});
const a = text("La sal", "La sal cubría las ventanas.", "Nadie durmió en la casa.");
const b = text("La luz", "Se apagó la luz del faro.", "Miraron hacia el mar.");
const c = text("El barco", "El barco volvió sin nadie.", "Amaneció con niebla.");

test("chapters are the same when they share their text, wherever they are and whatever their title", () => {
  expect(pairChapters([a, b, c], [text("Prólogo", "Hubo un naufragio."), c, { ...a, title: null }])).toEqual([
    -1, 2, 0,
  ]);
});

test("a chapter that was rewritten is known by its title, or by its place", () => {
  expect(pairChapters([a, b, c], [c, text("LA LUZ", "Todo es nuevo en este texto.")])).toEqual([2, 1]);
  expect(pairChapters([a, b, c], [a, text("Otro", "Todo es nuevo en este texto."), c])).toEqual([0, 1, 2]);
  expect(
    pairChapters([a, b], [text(null, "Primero, muy distinto."), text(null, "Segundo, también.")]),
  ).toEqual([0, 1]);
});

test("when it is not clear, it is a new one", () => {
  const added = [text(null, "Algo que no estaba antes."), text(null, "Otra cosa que no estaba.")];
  expect(pairChapters([a, b], [a, ...added, b])).toEqual([0, -1, -1, 1]);
  expect(pairChapters([], added)).toEqual([-1, -1]);
  expect(pairChapters([a], [])).toEqual([]);
});
