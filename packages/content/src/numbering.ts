const WORD = "(?:cap[íi]tulo|cap[íi]tol|cap\\.?|chapter|ch\\.?|chapitre|capitolo|kapitel|episodio|episode)";
const SIGN = "[.:)\\-–—]";
/** "Capítulo 3", "Capítulo 3: La sal", "Capítulo III La sal". */
// Roman numerals need something before them: "Chi" is a word.
const NAMED = new RegExp(
  `^${WORD}(?:\\s*(?=\\d)|\\s+|(?<=\\.))(\\d{1,5}|[ivxlcdm]{1,9})(?:\\s*${SIGN}+\\s*(.*)|\\s+(.*))?$`,
  "iu",
);
/** "3", "3. La sal", "3 - La sal". Without a sign, the number belongs to the title. */
const BARE = new RegExp(`^(\\d{1,5})(?:\\s*${SIGN}+\\s*(.*))?$`, "u");

const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };

function numberOf(digits: string): number {
  if (/^\d/.test(digits)) return Number(digits);
  const values = [...digits.toLowerCase()].map((letter) => ROMAN[letter]!);
  return values.reduce(
    (total, value, index) => total + (value < (values[index + 1] ?? 0) ? -value : value),
    0,
  );
}

/** "Capítulo 3: La sal" needs no other number in front. */
export const saysItsNumber = (title: string) => NAMED.test(title.trim());

/**
 * The number goes apart from the title. When the titles bring theirs, and all of them are the ones that the
 * chapters get by their place, they are taken out; otherwise they say something that would be lost, and only
 * tell whether there is something before the chapter 1.
 * `next` is the number that follows, in a work that already has chapters.
 */
export function numberChapters(
  titles: readonly (string | null)[],
  next?: number,
): { first: number; titles: (string | null)[] } {
  const unchanged = { first: next ?? 1, titles: [...titles] };
  const named = titles.map((title) => NAMED.exec(title?.trim() ?? ""));
  // A bare number is only trusted when others say the same.
  const bare = titles.map((title) => BARE.exec(title?.trim() ?? ""));
  const numbered = titles.flatMap((_, index) => {
    const found = named[index] ?? bare[index];
    return found ? [{ index, value: numberOf(found[1]!), rest: found[2] ?? found[3] ?? "" }] : [];
  });
  const [reference] = numbered;
  if (!reference || (numbered.length === 1 && !named[reference.index])) return unchanged;

  const first = reference.value - reference.index;
  const isAllowed = next === undefined ? first === 1 || (first === 0 && reference.index > 0) : first === next;
  if (!isAllowed || numbered.some(({ index, value }) => value !== index + first)) {
    const agree = numbered.filter(({ index, value }) => value === index).length;
    const hasFront = next === undefined && reference.index > 0 && agree * 2 > numbered.length;
    return hasFront ? { ...unchanged, first: 0 } : unchanged;
  }
  const own = new Map(numbered.map(({ index, rest }) => [index, rest.trim() || null]));
  return { first, titles: titles.map((title, index) => (own.has(index) ? own.get(index)! : title)) };
}
