/** Marks what is drawn inside a block but is not part of its text, such as a note number. */
export const NOT_TEXT = "data-not-text";

type Piece = { node: Text | HTMLBRElement; start: number; length: number };

/** Pieces of a block in the same order and with the same lengths as `blockText`. */
function pieces(element: Element): Piece[] {
  const result: Piece[] = [];
  let start = 0;
  const walker = element.ownerDocument.createTreeWalker(
    element,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    (node) =>
      node instanceof Element && node.hasAttribute(NOT_TEXT)
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  );
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Text) {
      result.push({ node, start, length: node.length });
      start += node.length;
    } else if (node instanceof HTMLBRElement) {
      result.push({ node, start, length: 1 });
      start += 1;
    }
  }
  return result;
}

export const textOf = (element: Element) =>
  pieces(element)
    .map(({ node }) => (node instanceof Text ? node.data : "\n"))
    .join("");

/** Measures characters of one block. */
export class BlockText {
  readonly length: number;
  private readonly pieces: Piece[];
  private readonly range: Range;

  constructor(element: Element) {
    this.pieces = pieces(element);
    const last = this.pieces.at(-1);
    this.length = last ? last.start + last.length : 0;
    this.range = element.ownerDocument.createRange();
  }

  /** Box of a character. Spaces hidden at the end of a line have none, so the next ones are tried. */
  private box(offset: number): DOMRect | null {
    for (let index = offset; index < Math.min(this.length, offset + 4); index++) {
      const piece = this.pieces.findLast((candidate) => candidate.start <= index);
      if (!(piece?.node instanceof Text)) continue;
      this.range.setStart(piece.node, index - piece.start);
      this.range.setEnd(piece.node, index - piece.start + 1);
      const [rect] = this.range.getClientRects();
      if (rect && rect.height > 0) return rect;
    }
    return null;
  }

  topOf(offset: number): number | null {
    return (this.box(Math.min(offset, this.length - 1)) ?? this.box(0))?.top ?? null;
  }

  /** First character of the line of text that crosses a height of the screen. */
  offsetAt(y: number): number {
    let low = 0;
    let high = Math.max(0, this.length - 1);
    while (low < high) {
      const middle = (low + high) >> 1;
      const box = this.box(middle);
      if (box && box.bottom > y) high = middle;
      else low = middle + 1;
    }
    return low;
  }
}
