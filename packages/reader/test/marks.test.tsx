// @vitest-environment jsdom
import type { ContentDocument } from "@app/content";
import { blockText } from "@app/content";
import { act } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { textOf } from "../src/dom-text.ts";
import { selectedText, type TextMark } from "../src/index.ts";
import { image, media, paragraph, pretendBrowser, render, text } from "./render.tsx";

const mark = (start: [string, number], end: [string, number], more: Partial<TextMark> = {}): TextMark => ({
  id: "m",
  kind: "highlight",
  color: "yellow",
  hasNote: false,
  start: { blockId: start[0], offset: start[1] },
  end: { blockId: end[0], offset: end[1] },
  ...more,
});
const marked = (host: HTMLElement, id = "m") =>
  [...host.querySelectorAll(`mark[data-mark-id="${id}"]`)].map((element) => element.textContent).join("|");
const block = (host: HTMLElement, id: string) =>
  host.querySelector<HTMLElement>(`article [data-block-id="${id}"]`)!;

beforeEach(() => void pretendBrowser());

describe("marks", () => {
  const blocks = [
    paragraph("a", "El faro ", text("se apagó", { type: "italic" }), " de noche."),
    paragraph("b", "Nadie—nadie—lo vio."),
    paragraph("c", "Fin."),
  ];

  test("a highlight crosses other formats and leaves the text as it was", async () => {
    const { host } = await render(blocks, [], { marks: [mark(["a", 3], ["a", 19])] });
    expect(marked(host)).toBe("faro |se apagó| de");
    expect(host.querySelector("mark em")?.textContent).toBe("se apagó");
    expect(textOf(block(host, "a"))).toBe(blockText(blocks[0]!));
  });

  test("a highlight over several paragraphs covers the ones in between", async () => {
    const { host } = await render(blocks, [], { marks: [mark(["a", 17], ["c", 3])] });
    expect(marked(host)).toBe("de noche.|Nadie—nadie—lo vio.|Fin");
  });

  test("where two highlights cross, the last one is seen", async () => {
    const marks = [mark(["c", 0], ["c", 3]), mark(["c", 1], ["c", 4], { id: "n", color: "pink" })];
    const { host } = await render(blocks, [], { marks });
    expect(marked(host)).toBe("F");
    expect(marked(host, "n")).toBe("in.");
    expect(host.querySelector<HTMLElement>('[data-mark-id="n"]')!.dataset.color).toBe("pink");
  });

  test("a note is announced at its end and does not count as text", async () => {
    const onMark = vi.fn();
    const note = mark(["b", 0], ["b", 5], { hasNote: true });
    const { host, click } = await render(blocks, [], { marks: [note], onMark });
    expect(textOf(block(host, "b"))).toBe(blockText(blocks[1]!));
    await click("SEE NOTE");
    expect(onMark).toHaveBeenLastCalledWith("m", expect.any(HTMLElement), "note");
    await act(() => host.querySelector<HTMLElement>("mark")!.click());
    expect(onMark).toHaveBeenLastCalledWith("m", expect.any(HTMLElement), "mark");
  });

  test("a bookmark shows beside a line and beside a picture", async () => {
    const marks = [
      mark(["a", 8], ["a", 16], { kind: "bookmark" }),
      mark(["p", 0], ["p", 0], { kind: "bookmark", id: "q" }),
    ];
    const { host } = await render([...blocks, media("p", image("mar"))], [], { marks });
    expect(host.querySelector("mark")).toBeNull();
    expect(block(host, "a").querySelector('[aria-label="BOOKMARK"]')).not.toBeNull();
    expect(block(host, "p").querySelector('[aria-label="BOOKMARK"]')).not.toBeNull();
    expect(textOf(block(host, "a"))).toBe(blockText(blocks[0]!));
  });

  test("chat messages count from their first letter, name included", async () => {
    const message = paragraph("m1", text("Mirta:", { type: "bold" }), " ¿Estás ahí?");
    const chat = { id: "k", type: "callout" as const, kind: "chat" as const, blocks: [message] };
    const { host } = await render([chat], [], { marks: [mark(["m1", 8], ["m1", 13])] });
    expect(marked(host)).toBe("Estás");
  });
});

describe("selection", () => {
  const blocks = [
    paragraph("a", "Uno ", text("dos", { type: "bold" }), " tres."),
    media("p", image("mar")),
    paragraph("b", "Cuatro cinco."),
  ];
  const document_: ContentDocument = { version: 1, blocks, footnotes: [] };
  const range = (start: [Node, number], end: [Node, number]) => {
    const result = document.createRange();
    result.setStart(...start);
    result.setEnd(...end);
    return result;
  };

  test("is told in characters of each block", async () => {
    const { host } = await render(document_.blocks);
    const a = block(host, "a");
    const b = block(host, "b");
    const bold = a.querySelector("strong")!.firstChild!;
    expect(selectedText(host, range([bold, 1], [b.firstChild!, 6]))).toEqual({
      start: { blockId: "a", offset: 5 },
      end: { blockId: "b", offset: 6 },
      text: "os tres.\nCuatro",
    });
  });

  test("a triple click ends at the start of the next block and does not take it", async () => {
    const { host } = await render(document_.blocks);
    const a = block(host, "a");
    const result = selectedText(host, range([a.firstChild!, 0], [block(host, "b"), 0]));
    expect(result).toMatchObject({ start: { offset: 0 }, end: { blockId: "a", offset: 13 } });
  });

  test("only counts what is inside the chapter", async () => {
    const { host } = await render(document_.blocks);
    const outside = document.body.appendChild(document.createElement("p"));
    outside.textContent = "Fuera";
    expect(selectedText(host, range([outside.firstChild!, 0], [outside.firstChild!, 3]))).toBeNull();
    const a = block(host, "a");
    expect(selectedText(host, range([a.firstChild!, 3], [a.firstChild!, 4]))).toBeNull();
    outside.remove();
  });
});
