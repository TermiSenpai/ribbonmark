// @vitest-environment jsdom
import { type Block, blockText } from "@app/content";
import { act } from "react";
import { beforeEach, expect, test } from "vitest";
import { textOf } from "../src/dom-text.ts";
import { paragraph, pretendBrowser, render, text } from "./render.tsx";

beforeEach(() => void pretendBrowser());
const bold = { type: "bold" } as const;
const chat = (...blocks: Block[]): Block => ({ id: "c", type: "callout", kind: "chat", blocks });

test("in a conversation each speaker has a side, and the text stays the same", async () => {
  const blocks = [
    paragraph("1", text("Teo:", bold), " ¿Has visto el puerto?"),
    paragraph("2", text("Mirta", bold), ": No hay puerto."),
    paragraph("3", "Nunca lo hubo."),
    paragraph("4", text("Teo:", bold), " Pues eso digo."),
  ];
  const { host } = await render([chat(...blocks)]);
  const messages = [...host.querySelectorAll("[data-side]")];
  expect(messages.map((message) => message.getAttribute("data-side"))).toEqual([
    "start",
    "end",
    "end",
    "start",
  ]);
  expect(messages.map((message) => message.querySelector("strong")?.textContent)).toEqual([
    "Teo",
    "Mirta",
    undefined,
    "Teo",
  ]);
  expect(messages.map((message) => textOf(message))).toEqual(blocks.map(blockText));
});

test("with more than two speakers everyone is on the same side", async () => {
  const { host } = await render([
    chat(...["A", "B", "C"].map((name) => paragraph(name, text(name, bold), " hola"))),
  ]);
  expect([...host.querySelectorAll("[data-side]")].map((item) => item.getAttribute("data-side"))).toEqual([
    "start",
    "start",
    "start",
  ]);
});

test("the note of the author always says what it is", async () => {
  const { host } = await render([
    { id: "n", type: "callout", kind: "author-note", blocks: [paragraph("p", "Gracias.")] },
  ]);
  expect(host.querySelector("aside")!.textContent).toBe("AUTHORGracias.");
});

test("a letter is signed at its end", async () => {
  const italic = { type: "italic" } as const;
  const { host } = await render([
    {
      id: "n",
      type: "callout",
      kind: "letter",
      blocks: [paragraph("p", "No bajes."), paragraph("q", text("Tu padre", italic))],
    },
  ]);
  const signed = [...host.querySelectorAll("aside p")].map((item) => item.hasAttribute("data-signature"));
  expect(signed).toEqual([false, true]);
});

test("a footnote opens next to the text without adding blocks to the chapter", async () => {
  const { host, click } = await render(
    [{ id: "a", type: "paragraph", content: [text("En 1911"), { type: "footnoteRef", footnoteId: "x" }] }],
    [{ id: "x", blocks: [paragraph("n", "Con aceite.")] }],
  );
  await click("NOTE 1");
  const note = host.querySelector<HTMLElement>("[popover]")!;
  expect(note.hasAttribute("data-open")).toBe(true);
  expect(note.textContent).toContain("Con aceite.");
  expect(host.querySelectorAll('article [data-block-id="n"]')).toHaveLength(1);
  expect(note.closest("article")).toBeNull();
  await act(() => note.querySelector<HTMLElement>("button")!.click());
  expect(note.hasAttribute("data-open")).toBe(false);
});
