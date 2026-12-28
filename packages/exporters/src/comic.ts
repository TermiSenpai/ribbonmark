import { picturesOf } from "@app/content";
import { type ExportedFile, type ExportedWork, extensionOf } from "./work.ts";
import { escapeXml } from "./xhtml.ts";

/** The pictures alone, in a folder for each chapter, with `ComicInfo.xml` for the programs that read comics. */
export function workToComic({ data, cover, chapters, assets }: ExportedWork): ExportedFile[] {
  const digits = (count: number) => Math.max(3, String(count).length);
  const pages: ExportedFile[] = [];
  const marks: string[] = [];
  const add = (path: string, asset: string, start?: string) => {
    const type =
      asset === cover && !marks.some((mark) => mark.includes("FrontCover")) ? ' Type="FrontCover"' : "";
    const mark = start ? ` Bookmark="${escapeXml(start)}"` : "";
    marks.push(`<Page Image="${pages.length}"${type}${mark}/>`);
    pages.push({ path: `${path}.${extensionOf(assets.get(asset))}`, asset });
  };
  const drawn = chapters.flatMap(({ document }) => document.blocks.flatMap(picturesOf));
  if (cover && drawn.every(({ src }) => src !== cover)) add("cover", cover);

  chapters.forEach(({ number, title, document }, index) => {
    const pictures = document.blocks.flatMap(picturesOf).filter(({ kind }) => kind === "image");
    const folder = String(index + 1).padStart(digits(chapters.length), "0");
    pictures.forEach(({ src }, place) => {
      const start =
        place === 0 && chapters.length > 1 ? [number, title].filter(Boolean).join(". ") : undefined;
      add(`${folder}/${String(place + 1).padStart(digits(pictures.length), "0")}`, src, start);
    });
  });

  const [only] = chapters.length === 1 ? chapters : [];
  const fields: [string, string | number | null | undefined][] = [
    ["Title", only?.title],
    ["Series", data.title],
    ["Number", only?.number],
    ["Summary", data.synopsis],
    ["Year", data.year],
    ["Writer", data.authors.join(", ")],
    ["Genre", data.genres.join(", ")],
    ["Tags", data.tags.join(", ")],
    ["PageCount", pages.length],
    ["LanguageISO", data.language],
    ["Manga", data.kind === "manga" ? (data.readingDirection === "rtl" ? "YesAndRightToLeft" : "Yes") : null],
    ["AgeRating", data.ageRating],
  ];
  const lines = fields.flatMap(([name, value]) =>
    value ? [`  <${name}>${escapeXml(String(value))}</${name}>`] : [],
  );
  const info = `<?xml version="1.0" encoding="utf-8"?>
<ComicInfo>
${lines.join("\n")}
  <Pages>
    ${marks.join("\n    ")}
  </Pages>
</ComicInfo>
`;
  return [{ path: "ComicInfo.xml", text: info }, ...pages];
}
