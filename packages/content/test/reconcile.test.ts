import * as fc from "fast-check";
import { expect, test } from "vitest";
import { allBlocks, reconcileIds } from "../src/index.ts";
import { counter, doc, p } from "./helpers.ts";

const A = "El tranvía de las siete salió vacío con todas las luces encendidas.";
const B = "Inés guardó las llaves en el bolsillo. La lluvia golpeaba contra el toldo.";
const C = "El revisor contó las monedas. Le faltaban dos y nadie quiso mirarle.";
const ids = (d: ReturnType<typeof doc>) => allBlocks(d).map((b) => b.id);
const run = (before: string[], after: string[]) =>
  ids(
    reconcileIds(
      doc(...before.map((t, i) => p(`old${i + 1}`, t))),
      doc(...after.map((t, i) => p(`tmp${i}`, t))),
      counter(),
    ),
  );

test("identical paragraphs keep their ids", () => {
  expect(run([A, B, C], [A, B, C])).toEqual(["old1", "old2", "old3"]);
});

test("an inserted paragraph gets a new id and the rest keep theirs", () => {
  expect(run([A, C], [A, B, C])).toEqual(["old1", "new1", "old2"]);
});

test("a deleted paragraph does not pass its id on", () => {
  expect(run([A, B, C], [A, C])).toEqual(["old1", "old3"]);
});

test("a retouched paragraph keeps its id", () => {
  const retouched = "Inés guardó por fin las llaves en el bolsillo. La lluvia ya golpeaba contra el toldo.";
  expect(run([A, B, C], [A, retouched, C])).toEqual(["old1", "old2", "old3"]);
});

test("a rewritten paragraph gets a new id", () => {
  const other = "Un gato dormía sobre el mostrador de la estafeta desde mucho antes del verano.";
  expect(run([A, B, C], [A, other, C])).toEqual(["old1", "new1", "old3"]);
});

test("a short line keeps its id only when both neighbours match", () => {
  expect(run([A, "—Sí.", C], [A, "—No.", C])).toEqual(["old1", "old2", "old3"]);
  expect(run([A, "—Sí.", C], [B, "—No.", C])).toEqual(["new1", "new2", "old3"]);
});

test("a repeated short line is matched by position", () => {
  expect(run(["—Sí.", A, "—Sí.", B], ["—Sí.", A, "—Sí.", B])).toEqual(["old1", "old2", "old3", "old4"]);
});

test("the longest piece of a split paragraph inherits the id", () => {
  const long = "Inés guardó las llaves en el bolsillo, junto al billete, la carta y el lápiz rojo.";
  const short = "La lluvia golpeaba contra el toldo.";
  expect(run([A, `${short} ${long}`, C], [A, short, long, C])).toEqual(["old1", "new1", "old2", "old3"]);
});

test("two joined paragraphs keep the id of the longest", () => {
  const short = "La lluvia golpeaba contra el toldo.";
  const long = "Inés guardó las llaves en el bolsillo, junto al billete, la carta y el lápiz rojo.";
  expect(run([A, short, long, C], [A, `${short} ${long}`, C])).toEqual(["old1", "old3", "old4"]);
});

test("a paragraph moved elsewhere keeps its id", () => {
  expect(run([A, B, C], [B, C, A])).toEqual(["old2", "old3", "old1"]);
});

test("changing the type of a block gives it a new id", () => {
  const before = doc(p("old1", A));
  const after = doc({ id: "t", type: "heading", level: 2, content: [{ type: "text", text: A }] });
  expect(ids(reconcileIds(before, after, counter()))).toEqual(["new1"]);
});

test("blocks inside containers keep their ids", () => {
  const before = doc({ id: "q", type: "quote", blocks: [p("in1", A), p("in2", B)] });
  const after = doc({ id: "x", type: "quote", blocks: [p("y", A), p("z", B)] });
  expect(ids(reconcileIds(before, after, counter()))).toEqual(["q", "in1", "in2"]);
});

test("ids are always unique, whatever the edit", async () => {
  const line = fc.constantFrom(A, B, C, "—Sí.", "—No.", "Y subió.", `${A} ${B}`);
  await fc.assert(
    fc.property(fc.array(line, { maxLength: 14 }), fc.array(line, { maxLength: 14 }), (before, after) => {
      const result = run(before, after);
      expect(result).toHaveLength(after.length);
      expect(new Set(result).size).toBe(result.length);
    }),
    { numRuns: 400 },
  );
});

test("a long chapter is reconciled quickly", () => {
  const many = Array.from({ length: 3000 }, (_, i) => `Párrafo número ${i} con texto propio ${i * 7}.`);
  const edited = many.map((t, i) => (i % 50 === 0 ? `${t} Retocado.` : t));
  const start = performance.now();
  const result = run(many, edited);
  expect(performance.now() - start).toBeLessThan(1500);
  expect(result.filter((id) => id.startsWith("old"))).toHaveLength(3000);
});
