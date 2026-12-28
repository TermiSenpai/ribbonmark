import { type Block, type ContentDocument, picturesOf } from "@app/content";
import type { Picture } from "./pictures.ts";

/** What takes a page of its own: a picture, or whatever is written or played between two of them. */
export type ComicPage = {
  blockId: string;
  /** 0..1, where it starts in its block. A gallery has several pages. */
  fraction: number;
  picture?: Picture;
  blocks?: Block[];
};

export function comicPages({ blocks }: ContentDocument): ComicPage[] {
  const pages: ComicPage[] = [];
  let between: Block[] = [];
  const close = () => {
    if (between.some((block) => block.type !== "sceneBreak")) {
      pages.push({ blockId: between[0]!.id, fraction: 0, blocks: between });
    }
    between = [];
  };
  for (const block of blocks) {
    const items = picturesOf(block);
    const pictures = items.filter((item) => item.kind === "image");
    if (pictures.length === 0 || pictures.length < items.length || items.some((item) => item.spoiler)) {
      between.push(block);
      continue;
    }
    close();
    pictures.forEach((picture, index) => {
      pages.push({ blockId: block.id, fraction: index / pictures.length, picture });
    });
  }
  close();
  return pages;
}

const isWide = ({ picture }: ComicPage) => (picture?.width ?? 0) > (picture?.height ?? 0);

/** Which pages are seen together, by their index. */
export function screensOf(
  pages: readonly ComicPage[],
  { columns, coverAlone }: { columns: 1 | 2; coverAlone: boolean },
): number[][] {
  const screens: number[][] = [];
  const goesAlone = (index: number) =>
    columns === 1 || (index === 0 && coverAlone) || !pages[index]!.picture || isWide(pages[index]!);
  for (let index = 0; index < pages.length; index++) {
    if (goesAlone(index) || index + 1 === pages.length || goesAlone(index + 1)) screens.push([index]);
    else screens.push([index, ++index]);
  }
  return screens;
}
