import type { Block, ContentDocument, Footnote, Inline, Mark, Media } from "@app/content";

/** Text for a page or an attribute, without the signs that XML cannot have. */
export const escapeXml = (text: string) =>
  text
    .replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const tags: Partial<Record<Mark["type"], string>> = {
  bold: "strong",
  italic: "em",
  underline: "u",
  strike: "s",
  superscript: "sup",
  code: "code",
};

/** `data-*` say what a book has no tag for. The app reads them again, and other readers ignore them. */
export class XhtmlWriter {
  private readonly notesInUse: Footnote[];
  private readonly numbers: Map<string, number>;
  private readonly resolve: (path: string) => string;

  constructor(document: ContentDocument, resolve: (path: string) => string) {
    const called = JSON.stringify(document);
    // One that lost its call would be a loose paragraph at the end of the chapter.
    this.notesInUse = document.footnotes.filter(({ id }) =>
      called.includes(`"footnoteId":${JSON.stringify(id)}`),
    );
    this.numbers = new Map(this.notesInUse.map((note, index) => [note.id, index + 1]));
    this.resolve = resolve;
  }

  blocks(blocks: readonly Block[]): string {
    return blocks.map((block) => this.block(block)).join("\n");
  }

  notes(title: string): string {
    if (this.notesInUse.length === 0) return "";
    const notes = this.notesInUse.map(
      ({ id, blocks }) =>
        `<aside epub:type="footnote" role="doc-footnote" data-block="note" id="fn-${escapeXml(id)}">\n${this.blocks(blocks)}\n</aside>`,
    );
    return `<section epub:type="footnotes" class="notes">\n<h2>${escapeXml(title)}</h2>\n${notes.join("\n")}\n</section>`;
  }

  private block(block: Block): string {
    switch (block.type) {
      case "paragraph": {
        const text = block.content.map((item) => (item.type === "text" ? item.text : "\n")).join("");
        // Without a letter or a number, it could be taken for a separator; with two breaks, for two paragraphs.
        const isPlain = (/[\p{L}\p{N}]/u.test(text) || text.trim() === "") && !/\n\s*\n/.test(text);
        return `<p${isPlain ? "" : ' data-block="paragraph"'}>${this.inlines(block.content)}</p>`;
      }
      case "heading":
        return `<h${block.level}>${this.inlines(block.content)}</h${block.level}>`;
      case "verse":
        return `<p class="verse" data-block="verse">${this.inlines(block.content)}</p>`;
      case "code": {
        const language = block.language ? ` data-language="${escapeXml(block.language)}"` : "";
        // The first line end after the tag is not part of the text.
        return `<pre data-block="code"${language}>\n${escapeXml(block.text)}</pre>`;
      }
      case "sceneBreak":
        return "<hr/>";
      case "quote":
        return `<blockquote>\n${this.blocks(block.blocks)}\n</blockquote>`;
      case "callout": {
        const title = block.title?.trim()
          ? `<p class="title" data-title="">${escapeXml(block.title)}</p>\n`
          : "";
        return `<section class="callout ${block.kind}" data-block="${block.kind}">\n${title}${this.blocks(block.blocks)}\n</section>`;
      }
      case "list": {
        const items = block.items.map((item) => `<li>\n${this.blocks(item)}\n</li>`).join("\n");
        if (!block.ordered) return `<ul>\n${items}\n</ul>`;
        return `<ol${(block.start ?? 1) !== 1 ? ` start="${block.start}"` : ""}>\n${items}\n</ol>`;
      }
      case "table": {
        const row = (cells: Inline[][], tag: string) =>
          `<tr>${cells.map((cell) => `<${tag}>${this.inlines(cell)}</${tag}>`).join("")}</tr>`;
        const body = block.rows.map((cells) => row(cells, "td")).join("\n");
        return `<table data-block="table">\n<thead>${row(block.header, "th")}</thead>\n${body ? `<tbody>\n${body}\n</tbody>\n` : ""}</table>`;
      }
      case "media":
        return this.figure(block.media);
      case "gallery":
        return `<figure class="gallery" data-block="gallery">\n${block.items.map((item) => this.figure(item)).join("\n")}\n</figure>`;
      case "unknown": {
        const raw = escapeXml(JSON.stringify(block.raw) ?? "null");
        return `<div data-block="unknown" data-type="${escapeXml(block.originalType)}" data-raw="${raw}"></div>`;
      }
    }
  }

  private figure(media: Media): string {
    const { caption, credit, spoiler, placement } = media;
    const written = media.kind === "image" ? media.text?.trim() : undefined;
    const attributes = [
      placement && placement !== "column" ? ` class="${placement}" data-placement="${placement}"` : "",
      credit?.trim() ? ` data-credit="${escapeXml(credit.trim())}"` : "",
      written ? ` data-written="${escapeXml(written)}"` : "",
      spoiler ? ' data-spoiler=""' : "",
    ].join("");
    const text = caption?.trim() ? `<figcaption>${escapeXml(caption.trim())}</figcaption>` : "";
    return `<figure${attributes}>${this.media(media)}${text}</figure>`;
  }

  private media(media: Media): string {
    const src = escapeXml(this.resolve(media.src));
    const alt = escapeXml(media.alt);
    if (media.kind === "image") return `<img src="${src}" alt="${alt}"/>`;
    if (media.kind === "audio") return `<audio controls="" src="${src}" aria-label="${alt}">${alt}</audio>`;
    const poster = media.poster ? escapeXml(this.resolve(media.poster)) : null;
    const track = media.captions
      ? `<track kind="captions" src="${escapeXml(this.resolve(media.captions))}"/>`
      : "";
    // A reader that cannot play it shows at least its still.
    const still = poster ? `<img src="${poster}" alt="${alt}"/>` : alt;
    return `<video controls="" src="${src}" aria-label="${alt}"${poster ? ` poster="${poster}"` : ""}>${track}${still}</video>`;
  }

  private inlines(content: readonly Inline[]): string {
    return content
      .map((item) => {
        if (item.type === "break") return "<br/>";
        if (item.type === "footnoteRef") {
          const number = this.numbers.get(item.footnoteId);
          if (number === undefined) return "";
          return `<a epub:type="noteref" role="doc-noteref" href="#fn-${escapeXml(item.footnoteId)}">${number}</a>`;
        }
        return (item.marks ?? []).reduceRight((inner, mark) => wrap(mark, inner), escapeXml(item.text));
      })
      .join("");
  }
}

function wrap(mark: Mark, inner: string): string {
  if (mark.type === "link") return `<a href="${escapeXml(mark.href)}">${inner}</a>`;
  if (mark.type === "language") {
    const lang = escapeXml(mark.lang);
    return `<span lang="${lang}" xml:lang="${lang}">${inner}</span>`;
  }
  const tag = tags[mark.type];
  return `<${tag}>${inner}</${tag}>`;
}
