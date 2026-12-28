import { allBlocks, type ContentDocument, type Media } from "@app/content";

export type Picture = Extract<Media, { kind: "image" }>;

/** Goes on the button of each picture, with the keys of the ones it stands for. */
export const PICTURES = "data-pictures";
export const pictureKey = (blockId: string, index = 0) => `${blockId}/${index}`;

/** Every picture of a chapter by its key. */
export function picturesOf(document: ContentDocument): Map<string, Picture> {
  const pictures = new Map<string, Picture>();
  const notes = document.footnotes.flatMap((note) => note.blocks);
  for (const block of [...allBlocks(document), ...notes]) {
    const items = block.type === "media" ? [block.media] : block.type === "gallery" ? block.items : [];
    items.forEach((item, index) => {
      if (item.kind === "image") pictures.set(pictureKey(block.id, index), item);
    });
  }
  return pictures;
}

export const hasAnimations = (document: ContentDocument) =>
  [...picturesOf(document).values()].some((picture) => picture.animated);

/** Pictures that can be shown without telling what comes later, in the order of the chapter. */
export function reachedPictures(chapter: Element, finished: boolean): string[] {
  return [...chapter.querySelectorAll(`[${PICTURES}]`)]
    .filter((element) => !element.closest("details:not([open])"))
    .filter((element) => finished || element.getBoundingClientRect().top < window.innerHeight)
    .flatMap((element) => element.getAttribute(PICTURES)!.split(" "));
}
