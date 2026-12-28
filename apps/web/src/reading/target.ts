/** Where to open a chapter at, when it is not where it was left. */
export type ReadTarget = { note?: string; block?: string; from?: number; to?: number };

/** Reads it from an address that anyone may have written by hand. */
export function readTarget({ note, block, from, to }: Record<string, unknown>): ReadTarget {
  const isPlace = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;
  if (typeof note === "string") return { note };
  if (typeof block !== "string") return {};
  return { block, ...(isPlace(from) && isPlace(to) && to > from ? { from, to } : {}) };
}
