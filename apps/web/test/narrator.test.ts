import type { Block, ContentDocument } from "@app/content";
import { expect, test, vi } from "vitest";
import { Narrator, type Passage, passageAt, passagesOf } from "../src/reading/narrator.ts";

const paragraph = (id: string, text: string): Block => ({
  id,
  type: "paragraph",
  content: [{ type: "text", text, marks: [] }],
});
const documentOf = (...blocks: Block[]): ContentDocument => ({ version: 1, blocks, footnotes: [] });
const texts = (passages: Passage[]) => passages.map(({ text }) => text);

test("a text is said sentence by sentence, each one with its place", () => {
  const passages = passagesOf(documentOf(paragraph("a", "Llegó tarde. ¿Quién es? —dijo ella.")), "es");
  expect(passages[0]).toEqual({ blockId: "a", start: 0, text: "Llegó tarde." });
  expect(texts(passages).join(" ")).toBe("Llegó tarde. ¿Quién es? —dijo ella.");
  expect(
    passages.every(({ start, text }) => "Llegó tarde. ¿Quién es? —dijo ella.".startsWith(text, start)),
  ).toBe(true);
});

test("a sentence that never ends is divided where there is a pause", () => {
  const long = Array.from({ length: 60 }, (_, index) => `palabra${index}`).join(", ");
  const passages = passagesOf(documentOf(paragraph("a", long)), "es");
  expect(passages.length).toBeGreaterThan(2);
  expect(Math.max(...texts(passages).map((text) => text.length))).toBeLessThanOrEqual(220);
  expect(texts(passages).join(" ")).toBe(long);
  // Not even one without any pause is lost.
  const solid = "a".repeat(500);
  expect(texts(passagesOf(documentOf(paragraph("a", solid)), "es")).join("")).toBe(solid);
});

test("what is hidden, empty or not for the voice is not said", () => {
  const passages = passagesOf(
    documentOf(
      paragraph("a", "Uno."),
      { id: "b", type: "sceneBreak" },
      paragraph("c", "  "),
      { id: "d", type: "callout", kind: "spoiler", blocks: [paragraph("d1", "Muere.")] },
      { id: "e", type: "callout", kind: "letter", title: "Carta", blocks: [paragraph("e1", "Querida.")] },
      { id: "f", type: "code", text: "let a = 1" },
      paragraph("g", "* * *"),
    ),
    "es",
  );
  expect(texts(passages)).toEqual(["Uno.", "Querida."]);
});

test("pictures are described only for who asks for it", () => {
  const picture: Block = {
    id: "p",
    type: "media",
    media: { kind: "image", src: "x", alt: "Un faro de noche" },
  };
  const document = documentOf(paragraph("a", "Uno."), picture);
  expect(texts(passagesOf(document, "es"))).toEqual(["Uno."]);
  const described = passagesOf(document, "es", (alt) => `Imagen: ${alt}`);
  expect(described.at(-1)).toEqual({ blockId: "p", start: 0, text: "Imagen: Un faro de noche" });
});

test("it can start anywhere", () => {
  const document = documentOf(
    paragraph("a", "Uno. Dos."),
    { id: "b", type: "sceneBreak" },
    paragraph("c", "Tres."),
  );
  const passages = passagesOf(document, "es");
  expect(passageAt(document, passages, { blockId: "a", charOffset: 6 })).toBe(1);
  expect(passageAt(document, passages, { blockId: "b", charOffset: 0 })).toBe(2);
  expect(passageAt(document, passages, { blockId: "nothing", charOffset: 0 })).toBe(0);
  expect(passageAt(document, passages, null)).toBe(0);
});

function aNarrator(...lines: string[]) {
  const passages = lines.map((line): Passage => {
    const [blockId = "", text = ""] = line.split(":");
    return { blockId, start: 0, text };
  });
  const said: string[] = [];
  const cancel = vi.fn();
  let done: (result: "end" | "error") => void = () => undefined;
  const onEnd = vi.fn();
  const narrator = new Narrator({
    passages,
    say: (text, finish) => {
      said.push(text);
      done = finish;
      return cancel;
    },
    onChange: () => undefined,
    onEnd,
  });
  return { narrator, said, cancel, onEnd, finish: (result: "end" | "error" = "end") => done(result) };
}

test("it goes on by itself up to the end", () => {
  const { narrator, said, finish, onEnd } = aNarrator("a:1", "a:2", "b:3");
  narrator.play(1);
  finish();
  expect([said, narrator.state]).toEqual([["2", "3"], { playing: true, index: 2, failed: false }]);
  finish();
  expect(onEnd).toHaveBeenCalledOnce();
  expect(narrator.state.playing).toBe(false);
});

test("a pause says the same sentence again, and what was cut has nothing more to say", () => {
  const { narrator, said, finish, cancel } = aNarrator("a:1", "a:2");
  narrator.play(0);
  narrator.pause();
  expect(cancel).toHaveBeenCalledOnce();
  finish();
  expect([said, narrator.state.playing]).toEqual([["1"], false]);
  narrator.play();
  expect(said).toEqual(["1", "1"]);
});

test("it moves by paragraphs", () => {
  const { narrator, said } = aNarrator("a:1", "a:2", "b:3", "b:4", "c:5");
  narrator.play(1);
  narrator.skip(1);
  expect(said.at(-1)).toBe("3");
  narrator.skip(-1);
  expect(said.at(-1)).toBe("1");
  narrator.play(3);
  // First to the start of the one being said.
  narrator.skip(-1);
  expect(said.at(-1)).toBe("3");
  narrator.play(4);
  narrator.skip(1);
  expect(narrator.state.index).toBe(4);
});

test("at its time it stops, but not in the middle of a sentence", () => {
  vi.useFakeTimers({ now: 0 });
  const { narrator, said, finish } = aNarrator("a:1", "a:2", "a:3");
  narrator.stopAt(1000);
  narrator.play(0);
  finish();
  vi.setSystemTime(1500);
  finish();
  expect([said, narrator.state]).toEqual([["1", "2"], { playing: false, index: 2, failed: false }]);
  vi.useRealTimers();
});

test("when the device cannot speak it says so", () => {
  const { narrator, finish } = aNarrator("a:1");
  narrator.play(0);
  finish("error");
  expect(narrator.state).toEqual({ playing: false, index: 0, failed: true });
});
