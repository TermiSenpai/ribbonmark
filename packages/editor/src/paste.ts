const BLOCKS = "p, h1, h2, h3, h4, h5, h6, ul, ol, table, blockquote, pre, div, hr, section, article";
const WORD_LIST = "p[class^='MsoListParagraph'], p[style*='mso-list']";

/** Leaves what was copied from Word, Google Docs or a web page with its text and its format only. */
export function cleanPastedHtml(html: string): string {
  // Copied from this same editor: there is nothing to clean.
  if (html.includes("data-pm-slice")) return html;
  const { body } = new DOMParser().parseFromString(html, "text/html");
  for (const element of body.querySelectorAll("script, style, meta, link, title, template, iframe, object")) {
    element.remove();
  }
  for (const element of body.querySelectorAll("*")) {
    if (element.localName.includes(":")) element.replaceWith(...element.childNodes);
  }
  wordLists(body);
  for (const line of body.querySelectorAll("br")) {
    if (line.parentElement?.querySelector(`:scope > :is(${BLOCKS})`)) line.remove();
  }
  for (const paragraph of body.querySelectorAll("p, h1, h2, h3, h4, h5, h6")) {
    const isEmpty = !paragraph.textContent?.trim() && !paragraph.querySelector("[data-note]");
    if (isEmpty && !paragraph.closest("li, td, th")) paragraph.remove();
  }
  for (const cell of body.querySelectorAll("td, th")) flattenCell(cell);
  // The underline of a link is its look, not a format.
  for (const element of body.querySelectorAll<HTMLElement>("a, a *")) {
    element.style.removeProperty("text-decoration");
    element.style.removeProperty("text-decoration-line");
  }
  return body.innerHTML;
}

/** The cells of our tables hold lines of text, not blocks. */
function flattenCell(cell: Element) {
  const blocks = [...cell.querySelectorAll(BLOCKS)].filter((block) => !block.querySelector(BLOCKS));
  for (const [index, block] of blocks.entries()) {
    const isLast = index === blocks.length - 1;
    block.replaceWith(...block.childNodes, ...(isLast ? [] : [cell.ownerDocument.createElement("br")]));
  }
  for (const block of cell.querySelectorAll(BLOCKS)) block.replaceWith(...block.childNodes);
}

/** Word writes its lists as paragraphs with a bullet at the start. */
function wordLists(body: HTMLElement) {
  /** The open list of each level. */
  let open: HTMLElement[] = [];
  let previous: Element | null = null;
  for (const paragraph of body.querySelectorAll<HTMLElement>(WORD_LIST)) {
    const level = Number(/level(\d)/.exec(paragraph.getAttribute("style") ?? "")?.[1] ?? 1);
    let isOrdered = false;
    for (const sign of paragraph.querySelectorAll("span[style*='mso-list']")) {
      isOrdered = /^\s*(\d+|[a-z]{1,4})[.)]/i.test(sign.textContent ?? "");
      sign.remove();
    }
    if (paragraph.previousElementSibling !== previous || previous === null) open = [];
    open = open.slice(0, level);
    while (open.length < level) {
      const list = body.ownerDocument.createElement(isOrdered ? "ol" : "ul");
      const parent = open.at(-1);
      if (parent) (parent.lastElementChild ?? parent.appendChild(newItem(parent))).append(list);
      else paragraph.before(list);
      open.push(list);
    }
    const list = open.at(-1)!;
    const item = newItem(list);
    list.append(item);
    item.append(paragraph);
    previous = open[0]!;
  }
}

const newItem = (list: Element) => list.ownerDocument.createElement("li");
