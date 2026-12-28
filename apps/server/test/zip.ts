import { buffer } from "node:stream/consumers";
import yazl from "yazl";

/** A ZIP file in memory. */
export function zip(files: Record<string, string | Buffer>): Promise<Buffer> {
  const file = new yazl.ZipFile();
  for (const [name, data] of Object.entries(files)) file.addBuffer(Buffer.from(data), name);
  file.end();
  return buffer(file.outputStream);
}

type Book = {
  title: string;
  author?: string;
  /** Title and paragraphs, or HTML when it starts with a tag. */
  chapters: [string, ...string[]][];
  files?: Record<string, Buffer>;
};

export function epub({ title, author, chapters, files = {} }: Book): Promise<Buffer> {
  const pages = chapters.map(([name, ...texts], index) => ({
    path: `c${index + 1}.xhtml`,
    name,
    html: `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${name}</title></head><body><h1>${name}</h1>${texts
      .map((text) => (text.startsWith("<") ? text : `<p>${text}</p>`))
      .join("")}</body></html>`,
  }));
  const cover = Object.keys(files).find((name) => name.startsWith("cover."));
  return zip({
    mimetype: "application/epub+zip",
    "META-INF/container.xml": `<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles>
      <rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
    "OPS/book.opf": `<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${title}</dc:title>
      ${author ? `<dc:creator>${author}</dc:creator>` : ""}<dc:language>es</dc:language></metadata><manifest>
      <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
      ${pages.map(({ path }) => `<item id="${path}" href="${path}" media-type="application/xhtml+xml"/>`).join("")}
      ${Object.keys(files)
        .map(
          (name) =>
            `<item id="${name}" href="${name}" media-type="image/png"${name === cover ? ' properties="cover-image"' : ""}/>`,
        )
        .join("")}
      </manifest><spine>${pages.map(({ path }) => `<itemref idref="${path}"/>`).join("")}</spine></package>`,
    "OPS/nav.xhtml": `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body>
      <nav epub:type="toc"><ol>${pages.map(({ path, name }) => `<li><a href="${path}">${name}</a></li>`).join("")}</ol></nav></body></html>`,
    ...Object.fromEntries(pages.map(({ path, html }) => [`OPS/${path}`, html])),
    ...Object.fromEntries(Object.entries(files).map(([name, data]) => [`OPS/${name}`, data])),
  });
}
