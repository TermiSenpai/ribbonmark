import { type ContentDocument, documentMedia } from "@app/content";
import { expect, test } from "vitest";
import { type PagePicture, readPdf } from "../src/index.ts";
import { pdf, protectedPdf } from "./pdf-file.ts";

async function read(data: Buffer, name = "libro.pdf") {
  const drawn = new Map<string, PagePicture>();
  const work = await readPdf(data, name, async (path, page) => {
    drawn.set(path, { ...page, data: Uint8Array.from(page.data) });
  });
  return { work, drawn };
}
const texts = (document: ContentDocument) =>
  documentMedia(document).map((media) => (media.kind === "image" ? media.text : null));

/** Enough words for a page of a novel. */
const novelPage = Array.from({ length: 20 }, () => "y cuando la noche era de los que esperan");

test("every page is a picture that also keeps its text", async () => {
  const { work, drawn } = await read(pdf({ pages: [["El faro (viejo)", "estaba apagado."], []] }));
  expect(work.chapters).toHaveLength(1);
  const [{ title, document }] = work.chapters as [(typeof work.chapters)[0]];
  expect(title).toBeNull();
  expect(texts(document)).toEqual(["El faro (viejo) estaba apagado.", undefined]);
  expect(documentMedia(document).map(({ src }) => src)).toEqual([...drawn.keys()]);
  expect(work.cover).toBe([...drawn.keys()][0]);

  const [page, blank] = [...drawn.values()] as [PagePicture, PagePicture];
  expect([page.width, page.height, page.data.length]).toEqual([1600, 2133, 1600 * 2133 * 4]);
  const isInked = ({ data }: PagePicture) => data.some((value, index) => index % 4 === 0 && value < 80);
  expect([isInked(page), isInked(blank)]).toEqual([true, false]);
  expect([...blank.data.subarray(0, 4)]).toEqual([255, 255, 255, 255]);
});

test("a word cut at the end of a line is a whole word again", async () => {
  const pages = [["La tor-", "menta de San-", "Millán llegó", "a las tres - o antes"]];
  const { work } = await read(pdf({ pages }));
  expect(texts(work.chapters[0]!.document)).toEqual(["La tormenta de San-Millán llegó a las tres - o antes"]);
});

test("its table of contents says where the chapters begin", async () => {
  const outline = [
    { title: "Uno", page: 1, inside: [{ title: "Una parte", page: 2 }] },
    { title: "Dos: el año", page: 3 },
    { title: "En la misma", page: 3 },
  ];
  const pages = [["Portada"], ["a"], ["b"], ["c"], ["d"]];
  const { work } = await read(pdf({ pages, outline }));
  expect(work.chapters.map(({ title, document }) => [title, ...texts(document)])).toEqual([
    [null, "Portada"],
    ["Uno", "a", "b"],
    ["Dos: el año", "c", "d"],
  ]);
});

test("a table of contents under the title of the book is the one inside", async () => {
  const inside = [
    { title: "Uno", page: 0 },
    { title: "Dos", page: 1 },
  ];
  const { work } = await read(
    pdf({ pages: [["a"], ["b"]], outline: [{ title: "El libro", page: 0, inside }] }),
  );
  expect(work.chapters.map(({ title }) => title)).toEqual(["Uno", "Dos"]);
});

test("what it says about itself, and what can be known from its text", async () => {
  const about = { title: "La sal y la bruma", author: "Inés Rey; Ana Ruiz" };
  const { work } = await read(pdf({ ...about, pages: [novelPage, novelPage] }));
  expect(work).toMatchObject({
    format: "pdf",
    work: {
      title: "La sal y la bruma",
      authors: ["Inés Rey", "Ana Ruiz"],
      kind: "novel",
      language: "es",
      readingProfile: "fixed",
      readingDirection: "ltr",
    },
  });
});

test("without text it is a comic, and a title made by a program is not one", async () => {
  const { work } = await read(
    pdf({ title: "Microsoft Word - v2_final.docx", pages: [[], []] }),
    "kumo_3.pdf",
  );
  expect(work.work).toMatchObject({ title: "Kumo 3", kind: "comic", readingProfile: "paged" });
  expect(work.work.authors).toBeUndefined();
});

test("a page is never too big, whatever its shape", async () => {
  const shapes: [number, number][] = [
    [800, 600],
    [100, 14000],
    [2, 2],
  ];
  const sizes: number[][] = [];
  for (const size of shapes) {
    const { drawn } = await read(pdf({ pages: [[]], size }));
    const [page] = drawn.values();
    sizes.push([page!.width, page!.height]);
  }
  expect(sizes).toEqual([
    [2133, 1600],
    [114, 16000],
    [1600, 1600],
  ]);
});

test("what cannot be opened says why", async () => {
  await expect(read(protectedPdf)).rejects.toMatchObject({ code: "import.protected" });
  await expect(read(Buffer.from("%PDF-1.7 y nada más"))).rejects.toMatchObject({ code: "import.damaged" });
  await expect(read(pdf({ pages: [] }))).rejects.toMatchObject({ code: "import.nothing" });
});
