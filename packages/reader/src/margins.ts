type Pixels = { data: Uint8ClampedArray; width: number; height: number };

/** Part of the page, 0..1, that each side can lose. */
export type Margins = { left: number; right: number; top: number; bottom: number };

export const NO_MARGINS: Margins = { left: 0, right: 0, top: 0, bottom: 0 };
/** How far a channel can be from the edge and still be paper. A scan has some noise. */
const NOISE = 40;
/** Dots of a line, out of a hundred, that can be dirt. */
const DIRT = 0.5;
/** A page that would lose more than this is almost empty: it was drawn like that. */
const MOST = 0.7;

/** The empty edges of a page, which take room on a small screen. */
export function marginsOf({ data, width, height }: Pixels): Margins {
  const at = (x: number, y: number) => (y * width + x) * 4;
  const corners = [at(0, 0), at(width - 1, 0), at(0, height - 1), at(width - 1, height - 1)];
  const isLike = (a: number, b: number) =>
    [0, 1, 2].every((channel) => Math.abs(data[a + channel]! - data[b + channel]!) <= NOISE);
  const [paper] = corners as [number, ...number[]];
  if (!corners.every((corner) => isLike(corner, paper))) return NO_MARGINS;

  const isEmpty = (length: number, dot: (index: number) => number) => {
    let ink = 0;
    for (let index = 0; index < length; index++) if (!isLike(dot(index), paper)) ink++;
    return ink <= (length * DIRT) / 100;
  };
  const emptyLines = (count: number, length: number, dot: (line: number, index: number) => number) => {
    let lines = 0;
    while (lines < count && isEmpty(length, (index) => dot(lines, index))) lines++;
    return lines / count;
  };
  const margins = {
    left: emptyLines(width, height, (line, index) => at(line, index)),
    right: emptyLines(width, height, (line, index) => at(width - 1 - line, index)),
    top: emptyLines(height, width, (line, index) => at(index, line)),
    bottom: emptyLines(height, width, (line, index) => at(index, height - 1 - line)),
  };
  const isTooMuch = margins.left + margins.right > MOST || margins.top + margins.bottom > MOST;
  return isTooMuch ? NO_MARGINS : margins;
}
