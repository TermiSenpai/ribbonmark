import * as fc from "fast-check";
import { expect, test } from "vitest";
import {
  type Block,
  blockStarts,
  createLocator,
  reconcileIds,
  resolveLocator,
  textBlocks,
} from "../src/index.ts";
import { counter, doc, p } from "./helpers.ts";

const A = "El tranvía de las siete salió vacío con todas las luces encendidas.";
const B = "Inés guardó las llaves en el bolsillo. La lluvia golpeaba contra el toldo.";
const C = "El revisor contó las monedas. Le faltaban dos y nadie quiso mirarle.";
const base = doc(p("a", A), p("b", B), p("c", C));
const at = (blockId: string, charOffset: number) =>
  createLocator({ document: base, chapterId: "ch", contentRevision: 1, blockId, charOffset });

test("a position in an unchanged chapter is exact", () => {
  expect(resolveLocator(base, at("b", 40))).toEqual({ blockId: "b", charOffset: 40, precision: "exact" });
});

test("text added before the position inside the same paragraph moves the offset", () => {
  const edited = doc(p("a", A), p("b", `De verdad. ${B}`), p("c", C));
  expect(resolveLocator(edited, at("b", 40))).toEqual({ blockId: "b", charOffset: 51, precision: "exact" });
});

test("when the paragraph lost its id, nearby text finds it", () => {
  const edited = doc(p("z", C), p("y", B));
  expect(resolveLocator(edited, at("b", 40))).toEqual({ blockId: "y", charOffset: 40, precision: "quote" });
});

test("when nothing matches, the percentage is used and declared approximate", () => {
  const edited = doc(p("x", "Otra cosa distinta por completo."), p("y", "Y otra más, también nueva."));
  const found = resolveLocator(edited, at("c", 10));
  expect(found).toMatchObject({ blockId: "y", precision: "approximate" });
});

test("an empty chapter has no position", () => {
  expect(resolveLocator(doc(), at("a", 0))).toBeNull();
});

test("progress goes from 0 to 1", () => {
  expect(at("a", 0).chapterProgress).toBe(0);
  expect(at("c", C.length).chapterProgress).toBe(1);
});

test("after any edit a position is always found and always says how reliable it is", async () => {
  const sentence = fc.constantFrom(A, B, C, "—Sí.", "Y subió.", "Quedaban tres paradas hasta el puerto.");
  await fc.assert(
    fc.property(
      fc.array(sentence, { minLength: 1, maxLength: 10 }),
      fc.array(sentence, { minLength: 1, maxLength: 10 }),
      fc.nat(),
      fc.nat(),
      (before, after, pick, offset) => {
        const old = doc(...before.map((t, i) => p(`o${i}`, t)));
        const block = old.blocks[pick % old.blocks.length]!;
        const locator = createLocator({
          document: old,
          chapterId: "ch",
          contentRevision: 1,
          blockId: block.id,
          charOffset: offset % 60,
        });
        const next = reconcileIds(old, doc(...after.map((t, i) => p(`n${i}`, t))), counter());
        const found = resolveLocator(next, locator);
        expect(found).not.toBeNull();
        const target = textBlocks(next).find((b) => b.id === found!.blockId);
        expect(target).toBeDefined();
        expect(found!.charOffset).toBeGreaterThanOrEqual(0);
      },
    ),
    { numRuns: 400 },
  );
});

test("a position on a picture points to the picture, with how far down it was", () => {
  const figure: Block = { id: "fig", type: "media", media: { kind: "image", src: "x", alt: "" } };
  const [first, ...rest] = base.blocks;
  const document = doc(first!, figure, ...rest);
  const locator = createLocator({
    document,
    chapterId: "ch",
    contentRevision: 1,
    blockId: "fig",
    charOffset: 0,
    blockFraction: 0.4,
  });
  expect(locator.chapterProgress).toBeGreaterThan(0);
  expect(resolveLocator(document, locator)).toEqual({
    blockId: "fig",
    charOffset: 0,
    blockFraction: 0.4,
    precision: "exact",
  });
  // Without the picture, the text that followed it is the closest place.
  expect(resolveLocator(base, locator)).toMatchObject({
    blockId: rest[0]!.id,
    charOffset: 0,
    precision: "approximate",
  });
});

const page = (id: string): Block => ({ id, type: "media", media: { kind: "image", src: id, alt: "" } });
const comic = doc(page("p1"), page("p2"), page("p3"), page("p4"));
const onPage = (blockId: string, blockFraction = 0) =>
  createLocator({
    document: comic,
    chapterId: "ch",
    contentRevision: 1,
    blockId,
    charOffset: 0,
    blockFraction,
  });

test("in a chapter of pictures each one counts the same", () => {
  expect(onPage("p1").chapterProgress).toBe(0);
  expect(onPage("p3").chapterProgress).toBe(0.5);
  expect(onPage("p3", 0.5).chapterProgress).toBe(0.625);
  expect([...blockStarts(comic).values()]).toEqual([0, 0.25, 0.5, 0.75]);
});

test("a page that is gone leads to the one that took its place", () => {
  expect(resolveLocator(comic, onPage("p3"))).toMatchObject({ blockId: "p3", precision: "exact" });
  const without = doc(page("p1"), page("p2"), page("n3"), page("p4"));
  expect(resolveLocator(without, onPage("p3"))).toEqual({
    blockId: "n3",
    charOffset: 0,
    blockFraction: 0,
    precision: "approximate",
  });
});
