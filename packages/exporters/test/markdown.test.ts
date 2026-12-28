import type { Block, ContentDocument, Inline, Mark, Media } from "@app/content";
import { parseChapter } from "@app/importers";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { arbitraryDocument } from "../../content/test/arbitrary.ts";
import { chapterToMarkdown } from "../src/index.ts";
import { tidy } from "./tidy.ts";

const extensions = { image: "png", video: "mp4", audio: "mp3" };
const pathOf = (media: Media) => `media/${media.src}.${extensions[media.kind]}`;
const write = (title: string | null, document: ContentDocument) =>
  chapterToMarkdown({ title, document }, pathOf);
const read = (source: string) => {
  const parsed = parseChapter(source);
  return { title: parsed.title, document: tidy(parsed.document) };
};

const doc = (...blocks: Block[]): ContentDocument => ({ version: 1, blocks, footnotes: [] });
const text = (value: string, ...marks: Mark[]): Inline => ({ type: "text", text: value, marks });

test("any document comes back the same from Markdown", async () => {
  await fc.assert(
    fc.property(arbitraryDocument, (document) => {
      const source = write("Título", document);
      expect(read(source), source).toEqual({ title: "Título", document: tidy(document) });
    }),
    { numRuns: Number(process.env.RUNS ?? 400) },
  );
  // Hundreds of documents take a while when every other test is running too.
}, 30_000);

test("writes what an author would write", () => {
  const source = write("Las doce", {
    version: 1,
    blocks: [
      {
        id: "1",
        type: "paragraph",
        content: [
          text("Eran las 10:30. Dijo:no, "),
          text("nunca", { type: "italic" }),
          { type: "footnoteRef", footnoteId: "n1" },
          text(". "),
          text("Never", { type: "language", lang: "en" }),
        ],
      },
      { id: "2", type: "sceneBreak" },
      {
        id: "3",
        type: "callout",
        kind: "letter",
        title: "A Nora",
        blocks: [{ id: "4", type: "paragraph", content: [text("Ven pronto.")] }],
      },
      { id: "5", type: "verse", content: [text("La mar"), { type: "break" }, text("la mar")] },
      {
        id: "6",
        type: "media",
        media: { kind: "image", src: "faro", alt: "El faro", caption: "De noche", placement: "wide" },
      },
      {
        id: "7",
        type: "media",
        media: { kind: "image", src: "mapa", alt: "Mapa", credit: "Ana Ruiz", spoiler: true },
      },
    ],
    footnotes: [{ id: "n1", blocks: [{ id: "8", type: "paragraph", content: [text("O casi.")] }] }],
  });
  expect(source).toBe(`# Las doce

Eran las 10:30. Dijo:no, *nunca*[^n1]. <span lang="en">Never</span>

***

:::letter[A Nora]
Ven pronto.
:::

:::verse
La mar
la mar
:::

:::wide
![El faro](media/faro.png "De noche")
:::

:::media{credit="Ana Ruiz" spoiler}
![Mapa](media/mapa.png)
:::

[^n1]: O casi.
`);
});

test("what looks like Markdown in the text stays as text", () => {
  for (const value of [
    "# No es un título",
    ":::letter",
    "1. No es una lista",
    "- [ ] Tampoco",
    "<b>negrita</b> y <u>más</u>",
    "https://example.org y a@example.org",
    "*** * _ ~~ ` [^1] [a](b)",
    "Título\\",
    "Copyright &copy; &#64;",
  ]) {
    const document = doc({ id: "1", type: "paragraph", content: [text(value)] });
    expect(read(write(null, document)).document, value).toEqual(tidy(document));
  }
});

test("code keeps its lines", () => {
  const document = doc({ id: "1", type: "code", text: "\n  a\n```\n\n", language: "js" });
  expect(read(write("T", document)).document).toEqual(tidy(document));
});
