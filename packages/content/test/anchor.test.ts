import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import {
  type Anchor,
  type Block,
  blockText,
  bookmarkAnchor,
  type ContentDocument,
  createAnchor,
  reconcileIds,
  resolveAnchor,
  textBlocks,
} from "../src/index.ts";
import { counter, doc, p } from "./helpers.ts";

const chapter = doc(
  p("a", "La primera noche no durmió nadie en la casa del farero."),
  p("b", "Mirta bajó los ciento doce escalones sin encender la linterna. Al abrir la puerta, olía a fondo."),
  p("c", "Entonces la luz volvió y barrió la llanura de izquierda a derecha."),
  p("d", "—¿Quién anda ahí? —preguntó."),
  p("e", "Nadie contestó durante un buen rato, y eso fue lo peor de aquella noche."),
);

/** Anchor on a piece of text that appears once in one block. */
function on(document: ContentDocument, quote: string): Anchor {
  const block = textBlocks(document).find((candidate) => blockText(candidate).includes(quote))!;
  const offset = blockText(block).indexOf(quote);
  return createAnchor(
    document,
    1,
    { blockId: block.id, offset },
    { blockId: block.id, offset: offset + quote.length },
  )!;
}

/** What the anchor covers, read from the document and not from the anchor. */
function covered(document: ContentDocument, anchor: Anchor | null) {
  if (!anchor) return null;
  const blocks = textBlocks(document);
  const first = blocks.findIndex((block) => block.id === anchor.start.blockId);
  const last = blocks.findIndex((block) => block.id === anchor.end.blockId);
  return blocks
    .slice(first, last + 1)
    .map((block, index, all) =>
      blockText(block).slice(
        index === 0 ? anchor.start.offset : 0,
        index === all.length - 1 ? anchor.end.offset : undefined,
      ),
    )
    .join(" ");
}

/** The same chapter after the author saves it: only the text is known, ids have to be found again. */
const saved = (before: ContentDocument, ...texts: string[]) =>
  reconcileIds(before, doc(...texts.map((text) => p("", text))), counter());
const textsOf = (document: ContentDocument) => textBlocks(document).map(blockText);
const found = (after: ContentDocument, anchor: Anchor) => covered(after, resolveAnchor(after, 2, anchor));

describe("creating", () => {
  test("keeps the text, what is around it and how far it is", () => {
    const anchor = on(chapter, "sin encender la linterna");
    expect(anchor).toMatchObject({
      contentRevision: 1,
      quote: "sin encender la linterna",
      start: { blockId: "b" },
      end: { blockId: "b" },
    });
    expect(anchor.before.endsWith("ciento doce escalones ")).toBe(true);
    expect(anchor.after.startsWith(". Al abrir la puerta")).toBe(true);
    expect(anchor.progress).toBeGreaterThan(0.2);
    expect(anchor.progress).toBeLessThan(0.5);
  });

  test("leaves out the spaces at the ends of a careless selection", () => {
    const anchor = createAnchor(chapter, 1, { blockId: "a", offset: 2 }, { blockId: "a", offset: 11 })!;
    expect(anchor.quote).toBe("primera");
    expect(anchor.start.offset).toBe(3);
  });

  test("covers several blocks", () => {
    const anchor = createAnchor(chapter, 1, { blockId: "c", offset: 56 }, { blockId: "d", offset: 17 })!;
    expect(anchor.quote).toBe("a derecha.\n—¿Quién anda ahí?");
  });

  test("there is nothing to point at in an empty selection or an unknown block", () => {
    expect(createAnchor(chapter, 1, { blockId: "a", offset: 2 }, { blockId: "a", offset: 3 })).toBeNull();
    expect(createAnchor(chapter, 1, { blockId: "x", offset: 0 }, { blockId: "x", offset: 3 })).toBeNull();
  });

  test("a picture can be marked too", () => {
    const picture: Block = {
      id: "m",
      type: "media",
      media: { kind: "image", src: "faro.png", alt: "El faro" },
    };
    const document = doc(p("a", "Antes."), picture, p("b", "Después."));
    const anchor = createAnchor(document, 1, { blockId: "m", offset: 0 }, { blockId: "m", offset: 0 })!;
    expect(anchor.quote).toBe("");
    expect(resolveAnchor(document, 2, anchor)?.start.blockId).toBe("m");
    expect(resolveAnchor(chapter, 2, anchor)).toBeNull();
  });
});

describe("after the author changes the text", () => {
  const quote = "sin encender la linterna";
  const [a, b, c, d, e] = textsOf(chapter) as [string, string, string, string, string];

  test.each([
    ["nothing changed", [a, b, c, d, e], quote],
    ["text added before it in its paragraph", [a, `Aquella noche, ${b}`, c, d, e], quote],
    [
      "its paragraph was split in the middle of it",
      [a, b.replace("encender ", "encender\n"), c, d, e],
      quote,
    ],
    ["its paragraph joined the previous one", [`${a} ${b}`, c, d, e], quote],
    ["its paragraph moved to the end", [a, c, d, e, b], quote],
    ["a word of it was corrected", [a, b.replace("encender", "prender"), c, d, e], "sin prender la linterna"],
    [
      "it was rewritten and its neighbours were not",
      [a, b.replace(quote, "a oscuras"), c, d, e],
      "a oscuras",
    ],
    [
      "it changed together with the words before it",
      [a, b.replace("escalones sin encender", "peldaños sin prender"), c, d, e],
      "sin prender la linterna",
    ],
    ["it was deleted", [a, b.replace(` ${quote}`, ""), c, d, e], null],
    ["its paragraph was deleted", [a, c, d, e], null],
  ])("%s", (_, texts, expected) => {
    const after = saved(chapter, ...texts.flatMap((text) => text.split("\n")));
    expect(found(after, on(chapter, quote))).toBe(expected);
  });

  test("a mark on a single misspelled word survives its correction", () => {
    const before = doc(p("a", "Llegó con los hojos cerrados y no dijo nada más en toda la tarde."));
    const after = saved(before, "Llegó con los ojos cerrados y no dijo nada más en toda la tarde.");
    expect(found(after, on(before, "hojos"))).toBe("ojos");
  });

  test("a short text that appears many times keeps its own place", () => {
    const before = doc(p("a", "El mar estaba lejos."), p("b", "Nadie miraba el mar desde el faro."));
    const anchor = on(doc(before.blocks[1]!), "el mar");
    const after = saved(
      before,
      "Pues no.",
      "El mar estaba lejos, el mar.",
      "Nadie miraba el mar desde el faro.",
    );
    const result = resolveAnchor(after, 2, anchor)!;
    expect(result.start.blockId).toBe("b");
  });

  test("a short text is not placed on another that only looks the same", () => {
    const before = doc(p("a", "Un gato dormía en la barca vieja."), p("b", "La sal lo cubría todo."));
    const after = saved(
      before,
      "La sal lo cubría todo.",
      "Más tarde entró otro gato por la ventana del salón.",
    );
    expect(found(after, on(before, "gato"))).toBeNull();
  });

  test("small corrections, one after another, do not lose it", () => {
    const steps = [
      "Las olas llegaban hasta la puerta de la casa vieja del puerto",
      "Las olas ya llegaban hasta la puerta de la casa vieja del puerto",
      "Las olas ya subían hasta la puerta de la casa vieja del puerto",
      "Las aguas ya subían hasta la puerta de la casa vieja del puerto",
      "Las aguas ya subían hasta el umbral de la casa vieja del puerto",
      "Las aguas ya subían hasta el umbral de la casa blanca del puerto",
      "Las aguas ya subían hasta el umbral de la casa blanca del cabo",
    ];
    let document = doc(p("a", steps[0]!));
    let anchor: Anchor | null = on(document, steps[0]!);
    for (const step of steps.slice(1)) {
      document = saved(document, step);
      anchor = resolveAnchor(document, 2, anchor!);
      expect(covered(document, anchor)).toBe(step);
    }
  });

  test("a deleted text that comes back is found again", () => {
    const anchor = on(chapter, quote);
    const without = saved(chapter, a, c, d, e);
    expect(resolveAnchor(without, 2, anchor)).toBeNull();
    expect(found(saved(without, a, b, c, d, e), anchor)).toBe(quote);
  });
});

test("any split, join or move of paragraphs keeps the text of the note", async () => {
  const word = fc.stringMatching(/^[a-zñáé]{3,9}$/);
  const sentence = fc
    .uniqueArray(word, { minLength: 8, maxLength: 20 })
    .map((words) => `${words.join(" ")}.`);
  const edit = fc.record({
    kind: fc.constantFrom("split", "join", "move"),
    at: fc.nat(),
    to: fc.nat(),
  });
  await fc.assert(
    fc.property(
      fc.uniqueArray(sentence, { minLength: 2, maxLength: 8 }),
      fc.nat(),
      fc.array(edit, { maxLength: 5 }),
      (texts, which, edits) => {
        const before = doc(...texts.map((text, index) => p(`b${index}`, text)));
        const target = which % texts.length;
        const quote = texts[target]!.split(" ").slice(1, 7).join(" ");
        const length = quote.length;
        const offset = texts[target]!.indexOf(quote);
        const at = { blockId: `b${target}` };
        const anchor = createAnchor(before, 1, { ...at, offset }, { ...at, offset: offset + length })!;
        const next = [...texts];
        for (const { kind, at: from, to } of edits) {
          const index = from % next.length;
          const words = next[index]!.split(" ");
          const cut = 1 + (to % Math.max(1, words.length - 1));
          if (kind === "split" && words.length > 1)
            next.splice(index, 1, words.slice(0, cut).join(" "), words.slice(cut).join(" "));
          else if (kind === "join" && index + 1 < next.length)
            next.splice(index, 2, `${next[index]} ${next[index + 1]}`);
          else if (kind === "move" && next[index]!.includes(quote)) {
            const [moved] = next.splice(index, 1);
            next.splice(to % (next.length + 1), 0, moved!);
          }
        }
        expect(found(saved(before, ...next), anchor)).toBe(quote);
      },
    ),
    { numRuns: 300 },
  );
});

test("a bookmark takes the sentence that starts where the reader is", () => {
  const text = "Ya. No. Subió despacio los escalones. Arriba no había nadie.";
  const document = doc(p("a", text), p("b", "Fin."));
  const quoteAt = (blockId: string, offset: number) =>
    bookmarkAnchor(document, 1, { blockId, offset })?.quote;
  expect(quoteAt("a", 8)).toBe("Subió despacio los escalones.");
  expect(quoteAt("a", 0)).toBe("Ya. No. Subió despacio los escalones.");
  expect(quoteAt("a", text.length)).toBe("Arriba no había nadie.");
  expect(quoteAt("b", 0)).toBe("Fin.");
  expect(quoteAt("x", 0)).toBeUndefined();
  const long = doc(p("a", "palabra ".repeat(100)));
  expect(bookmarkAnchor(long, 1, { blockId: "a", offset: 0 })!.quote.length).toBeLessThanOrEqual(160);
});
