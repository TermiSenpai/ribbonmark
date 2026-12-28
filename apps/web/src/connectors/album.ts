import type { AlbumItem } from "@app/api-contract";

/** What is seen and what is heard, and how many are kept back for being further on. */
export function splitAlbum(items: readonly AlbumItem[], showsAll: boolean) {
  const shown = items.filter((item) => showsAll || item.reached);
  return {
    visuals: shown.filter(({ kind }) => kind !== "audio"),
    sounds: shown.filter(({ kind }) => kind === "audio"),
    hidden: items.length - shown.length,
  };
}
