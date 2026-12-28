import { documentMedia } from "@app/content";
import { labelsFor } from "./labels.ts";
import { type ExportedFile, type ExportedWork, extensionOf, MediaFiles, mimeOf, withPaths } from "./work.ts";
import { escapeXml, XhtmlWriter } from "./xhtml.ts";

const XML = '<?xml version="1.0" encoding="utf-8"?>';

const style = `body { line-height: 1.5; }
p { margin: 0; text-indent: 1.2em; }
h1, h2, h3, h4 { text-align: left; line-height: 1.25; margin: 1.5em 0 0.75em; }
h1 + p, h2 + p, h3 + p, h4 + p, hr + p, figure + p, blockquote p, li p, .callout p, .notes p { text-indent: 0; }
hr { border: 0; margin: 1.5em 0; text-align: center; }
hr::before { content: "* * *"; }
figure { margin: 1.25em 0; text-align: center; page-break-inside: avoid; break-inside: avoid; }
img, video { max-width: 100%; height: auto; }
figcaption { font-size: 0.875em; margin-top: 0.4em; }
blockquote { margin: 1em 1.5em; }
.verse { text-indent: 0; margin: 1em 0 1em 1.5em; }
.callout { border: 1px solid; border-radius: 0.3em; margin: 1.25em 0; padding: 0.75em 1em; }
.title { font-weight: bold; }
pre { white-space: pre-wrap; font-size: 0.875em; }
table { border-collapse: collapse; margin: 1em 0; }
td, th { border: 1px solid; padding: 0.3em 0.6em; text-align: left; }
aside { margin: 0.75em 0; font-size: 0.875em; }
`;

export function workToEpub(work: ExportedWork): ExportedFile[] {
  const { data } = work;
  const labels = labelsFor(data.language);
  const language = escapeXml(data.language);
  const media = new MediaFiles(work.assets, "media");
  const chapters = withPaths(work, media).map((chapter) => ({
    ...chapter,
    name: chapter.name.padStart(4, "0"),
    label: chapter.title?.trim() || `${labels.chapter} ${chapter.number}`,
  }));
  const cover = work.cover ? `media/cover.${extensionOf(work.assets.get(work.cover))}` : null;

  const page = (title: string, body: string, folder = "", profile?: string) => `${XML}
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${language}" xml:lang="${language}">
<head><title>${escapeXml(title)}</title><link rel="stylesheet" type="text/css" href="${folder}style.css"/></head>
<body${profile ? ` data-reading-profile="${profile}"` : ""}>
${body}
</body>
</html>
`;

  const texts = chapters.map(({ name, label, document }): ExportedFile => {
    const writer = new XhtmlWriter(document, (path) => `../${path}`);
    const body = [
      `<h1>${escapeXml(label)}</h1>`,
      writer.blocks(document.blocks),
      writer.notes(labels.notes),
    ].filter(Boolean);
    return {
      path: `OEBPS/text/${name}.xhtml`,
      text: page(label, body.join("\n"), "../", document.readingProfile),
    };
  });

  const links = chapters.map(
    ({ name, label }) => `<li><a href="text/${name}.xhtml">${escapeXml(label)}</a></li>`,
  );
  const navigation = page(
    labels.contents,
    `<nav epub:type="toc" role="doc-toc" id="toc">\n<h1>${labels.contents}</h1>\n<ol>\n${links.join("\n")}\n</ol>\n</nav>`,
  );
  const points = chapters.map(
    ({ name, label }, index) =>
      `<navPoint id="p${index + 1}" playOrder="${index + 1}"><navLabel><text>${escapeXml(label)}</text></navLabel><content src="text/${name}.xhtml"/></navPoint>`,
  );
  const identifier = `urn:uuid:${escapeXml(work.id)}`;
  const contents = `${XML}
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="${language}">
<head><meta name="dtb:uid" content="${identifier}"/><meta name="dtb:depth" content="1"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>
<docTitle><text>${escapeXml(data.title)}</text></docTitle>
<navMap>
${points.join("\n")}
</navMap>
</ncx>
`;

  const item = (id: string, href: string, type: string, properties = "") =>
    `<item id="${id}" href="${escapeXml(href)}" media-type="${type}"${properties ? ` properties="${properties}"` : ""}/>`;
  const files = [...media.files].map(([path, id], index) =>
    item(`m${index + 1}`, path, mimeOf(work.assets.get(id) ?? { id, mime: "application/octet-stream" })),
  );
  const manifest = [
    item("nav", "nav.xhtml", "application/xhtml+xml", "nav"),
    item("ncx", "toc.ncx", "application/x-dtbncx+xml"),
    item("style", "style.css", "text/css"),
    ...(cover && work.cover
      ? [
          item(
            "cover-image",
            cover,
            mimeOf(work.assets.get(work.cover) ?? { id: "", mime: "image/jpeg" }),
            "cover-image",
          ),
          item("cover", "cover.xhtml", "application/xhtml+xml"),
        ]
      : []),
    ...chapters.map(({ name }, index) =>
      item(`c${index + 1}`, `text/${name}.xhtml`, "application/xhtml+xml"),
    ),
    ...files,
  ];
  const spine = [
    ...(cover ? ['<itemref idref="cover" linear="no"/>'] : []),
    ...chapters.map((_, index) => `<itemref idref="c${index + 1}"/>`),
  ];
  const book = `${XML}
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id" xml:lang="${language}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
${metadata(work, identifier, cover !== null)}
</metadata>
<manifest>
${manifest.join("\n")}
</manifest>
<spine toc="ncx">
${spine.join("\n")}
</spine>
</package>
`;

  return [
    // It has to be the first one, and without compressing.
    { path: "mimetype", text: "application/epub+zip" },
    {
      path: "META-INF/container.xml",
      text: `${XML}
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
`,
    },
    { path: "OEBPS/package.opf", text: book },
    { path: "OEBPS/nav.xhtml", text: navigation },
    { path: "OEBPS/toc.ncx", text: contents },
    { path: "OEBPS/style.css", text: style },
    ...(cover && work.cover
      ? [
          {
            path: "OEBPS/cover.xhtml",
            text: page(
              labels.cover,
              `<figure epub:type="cover"><img src="${cover}" alt="${labels.cover}"/></figure>`,
            ),
          },
          { path: `OEBPS/${cover}`, asset: work.cover },
        ]
      : []),
    ...texts,
    ...media.list().map((file) => ({ ...file, path: `OEBPS/${file.path}` })),
  ];
}

function metadata(
  { data, updatedAt, chapters }: ExportedWork,
  identifier: string,
  hasCover: boolean,
): string {
  const media = new Set(chapters.flatMap(({ document }) => documentMedia(document).map(({ kind }) => kind)));
  const modes = [
    "textual",
    ...(media.has("image") || media.has("video") ? ["visual"] : []),
    ...(media.has("audio") || media.has("video") ? ["auditory"] : []),
  ];
  const element = (name: string, value: string | number | null, attributes = "") =>
    value === null || value === ""
      ? []
      : [`<${name}${attributes}>${escapeXml(String(value))}</${name.split(" ")[0]}>`];
  const property = (name: string, value: string) => `<meta property="${name}">${escapeXml(value)}</meta>`;
  return [
    `<dc:identifier id="id">${identifier}</dc:identifier>`,
    ...element("dc:title", data.title),
    ...data.authors.flatMap((author, index) => [
      ...element("dc:creator", author, ` id="author${index + 1}"`),
      `<meta refines="#author${index + 1}" property="role" scheme="marc:relators">aut</meta>`,
    ]),
    ...element("dc:language", data.language),
    ...element("dc:description", data.synopsis),
    ...[...data.genres, ...data.tags].flatMap((subject) => element("dc:subject", subject)),
    ...element("dc:date", data.year),
    ...(data.series
      ? [
          `<meta property="belongs-to-collection" id="series">${escapeXml(data.series)}</meta>`,
          '<meta refines="#series" property="collection-type">series</meta>',
          ...(data.seriesNumber !== null
            ? [`<meta refines="#series" property="group-position">${data.seriesNumber}</meta>`]
            : []),
        ]
      : []),
    property("dcterms:modified", updatedAt.toISOString().replace(/\.\d+Z$/, "Z")),
    ...modes.map((mode) => property("schema:accessMode", mode)),
    property("schema:accessibilityFeature", "tableOfContents"),
    property("schema:accessibilityFeature", "structuralNavigation"),
    property("schema:accessibilityHazard", "unknown"),
    ...(hasCover ? ['<meta name="cover" content="cover-image"/>'] : []),
    `<meta name="work-data" content="${escapeXml(JSON.stringify(data))}"/>`,
  ].join("\n");
}
