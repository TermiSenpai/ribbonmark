// @vitest-environment jsdom
import { type Block, blockText, type ContentDocument, textBlocks } from "@app/content";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import { textOf } from "../src/dom-text.ts";
import { ChapterView, type ReaderLabels } from "../src/index.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const labels: ReaderLabels = {
  unsupported: "UNSUPPORTED",
  mediaFailed: "FAILED",
  retry: "RETRY",
  openImage: "OPEN",
  close: "CLOSE",
  footnotes: "NOTES",
  backToText: "BACK",
  footnote: (id) => `NOTE ${id}`,
  callout: {
    letter: "LETTER",
    chat: "CHAT",
    system: "SYSTEM",
    "author-note": "NOTE",
    spoiler: "SPOILER",
    details: "MORE",
  },
};
const text = (value: string, ...marks: { type: "bold" | "italic" }[]) => ({
  type: "text" as const,
  text: value,
  marks,
});

async function render(blocks: Block[], footnotes: ContentDocument["footnotes"] = []) {
  const document_: ContentDocument = { version: 1, blocks, footnotes };
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(() =>
    root.render(
      <ChapterView
        document={document_}
        title="Uno"
        language="es"
        labels={labels}
        assetUrl={(id) => `/a/${id}`}
      />,
    ),
  );
  onTestFinished(async () => {
    await act(() => root.unmount());
    host.remove();
  });
  return { host, document: document_ };
}

test("what is on the page is exactly the text that positions count on", async () => {
  const { host, document: chapter } = await render(
    [
      { id: "a", type: "heading", level: 2, content: [text("Al otro lado")] },
      {
        id: "b",
        type: "paragraph",
        content: [
          text("—¿Cuándo? —dijo "),
          text("ella", { type: "bold" }, { type: "italic" }),
          text("—. A las 10:30."),
          { type: "footnoteRef", footnoteId: "1" },
          { type: "break" },
          text("Fin."),
        ],
      },
      { id: "v", type: "verse", content: [text("Uno"), { type: "break" }, text("dos")] },
      { id: "c", type: "code", text: "a  b\nc" },
      { id: "q", type: "quote", blocks: [{ id: "q1", type: "paragraph", content: [text("Dentro")] }] },
      {
        id: "l",
        type: "list",
        ordered: true,
        start: 3,
        items: [[{ id: "l1", type: "paragraph", content: [text("Tres")] }]],
      },
    ],
    [{ id: "1", blocks: [{ id: "n", type: "paragraph", content: [text("Una nota")] }] }],
  );
  for (const block of textBlocks(chapter)) {
    const element = host.querySelector(`[data-block-id="${block.id}"]`);
    expect(textOf(element!)).toBe(blockText(block));
  }
});

test("a dash is never left alone at the end of a line", async () => {
  const { host } = await render([{ id: "a", type: "paragraph", content: [text("—Ven —dijo Eva—. Ya.")] }]);
  const together = [...host.querySelectorAll("p span")].map((span) => span.textContent);
  expect(together).toEqual(["—Ven", "—dijo", "Eva—."]);
});

test("a picture keeps its space and says what it shows", async () => {
  const { host } = await render([
    {
      id: "m",
      type: "media",
      media: { kind: "image", src: "x1", alt: "Un faro", caption: "El faro", width: 64, height: 32 },
    },
  ]);
  const image = host.querySelector("img")!;
  expect([image.getAttribute("src"), image.alt, image.width, image.height]).toEqual([
    "/a/x1",
    "Un faro",
    64,
    32,
  ]);
  expect(host.querySelector("figcaption")?.textContent).toBe("El faro");
});

test("a picture that fails shows its description and can be tried again", async () => {
  const { host } = await render([
    { id: "m", type: "media", media: { kind: "image", src: "x1", alt: "Un faro" } },
  ]);
  await act(() => host.querySelector("img")!.dispatchEvent(new Event("error")));
  expect(host.querySelector("img")).toBeNull();
  expect(host.textContent).toContain("Un faro");
  await act(() => [...host.querySelectorAll("button")].find((b) => b.textContent === "RETRY")!.click());
  expect(host.querySelector("img")).not.toBeNull();
});

test("an unknown block is announced instead of hidden", async () => {
  const { host } = await render([{ id: "u", type: "unknown", originalType: "hologram", raw: {} }]);
  expect(host.textContent).toContain("UNSUPPORTED");
});

test("rendering does not complain about anything", async () => {
  const error = vi.spyOn(console, "error");
  onTestFinished(() => error.mockRestore());
  await render([
    { id: "t", type: "table", header: [[text("A")]], rows: [[[text("1")]], [[text("2")]]] },
    { id: "s", type: "sceneBreak" },
    {
      id: "k",
      type: "callout",
      kind: "details",
      title: "Más",
      blocks: [{ id: "k1", type: "paragraph", content: [text("x")] }],
    },
    {
      id: "g",
      type: "gallery",
      items: [
        { kind: "image", src: "a", alt: "" },
        { kind: "image", src: "b", alt: "" },
      ],
    },
    { id: "w", type: "media", media: { kind: "video", src: "v", alt: "Olas" } },
    { id: "z", type: "media", media: { kind: "audio", src: "s", alt: "Viento" } },
  ]);
  expect(error).not.toHaveBeenCalled();
});
