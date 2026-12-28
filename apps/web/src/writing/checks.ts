import { allBlocks, type ContentDocument, type Media, withoutEmptyLines } from "@app/content";

/** Something a reader would miss. None of them prevents publishing. */
export type Finding = {
  kind: "uploads" | "empty" | "alt" | "missing";
  count: number;
  /** The first place where it happens. */
  blockId?: string;
};

const ASSET_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function findingsOf(document: ContentDocument, uploading: number): Finding[] {
  const media = allBlocks(document).flatMap((block): { blockId: string; item: Media }[] => {
    if (block.type === "media") return [{ blockId: block.id, item: block.media }];
    if (block.type === "gallery") return block.items.map((item) => ({ blockId: block.id, item }));
    return [];
  });
  const find = (kind: Finding["kind"], isWrong: (item: Media) => boolean): Finding[] => {
    const wrong = media.filter(({ item }) => isWrong(item));
    return wrong.length === 0 ? [] : [{ kind, count: wrong.length, blockId: wrong[0]!.blockId }];
  };
  const findings: Finding[] = uploading > 0 ? [{ kind: "uploads", count: uploading }] : [];
  if (withoutEmptyLines(document).blocks.length === 0) findings.push({ kind: "empty", count: 1 });
  return [
    ...findings,
    ...find("alt", ({ kind, alt }) => kind !== "audio" && !alt.trim()),
    ...find("missing", ({ src }) => !ASSET_ID.test(src)),
  ];
}
