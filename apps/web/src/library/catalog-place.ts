/** Where somebody is in a catalog: one of its sections or a search, and the work that is open. */
export type CatalogPlace = {
  path?: string;
  /** Name of the section. */
  title?: string;
  text?: string;
  work?: string;
};

export function catalogPlace(search: Record<string, unknown>): CatalogPlace {
  const place: CatalogPlace = {};
  for (const name of ["path", "title", "text", "work"] as const) {
    const value = search[name];
    // A search for "1984" arrives as a number.
    if (value !== undefined && value !== null && value !== "") place[name] = String(value);
  }
  return place;
}
