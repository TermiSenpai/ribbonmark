import type { MediaCounts, ReadChapter, ReadText } from "@app/api-contract";
import {
  type Block,
  blockText,
  type ContentDocument,
  countWords,
  documentMedia,
  pictureText,
} from "@app/content";
import type { ImportedChapter } from "@app/importers";

export const describeChapter = ({ title, document }: ImportedChapter): ReadChapter => ({
  title,
  words: countWords(document),
  media: countMedia(document),
});

export function describeText({ title, document }: ImportedChapter): ReadText {
  const alone = (block: Block): ContentDocument => ({ ...document, blocks: [block], footnotes: [] });
  return {
    title,
    blocks: document.blocks.map((block) => {
      const own = alone(block);
      const media = countMedia(own);
      const hasMedia = Object.values(media).some((count) => count > 0);
      return {
        type: block.type,
        text: blockText(block) || pictureText(block),
        words: countWords(own),
        ...(hasMedia ? { media } : {}),
      };
    }),
  };
}

/** What is inside the files is not known yet: only their names. */
function countMedia(document: ContentDocument): MediaCounts {
  const media = documentMedia(document);
  const images = media.filter(({ kind }) => kind === "image");
  const animations = images.filter(({ src }) => /\.gif$/i.test(src)).length;
  return {
    images: images.length - animations,
    animations,
    videos: media.filter(({ kind }) => kind === "video").length,
    audios: media.filter(({ kind }) => kind === "audio").length,
  };
}
