import { type ExportedFile, type ExportedWork, extensionOf, MediaFiles, withPaths } from "./work.ts";

/** Everything as it is stored, ids included, to move a work to another server or to keep it. */
export function workToPackage(work: ExportedWork): ExportedFile[] {
  const media = new MediaFiles(work.assets, "media");
  const chapters = withPaths(work, media);
  const cover = work.cover ? `media/cover.${extensionOf(work.assets.get(work.cover))}` : null;
  const manifest = {
    type: "work-package",
    version: 1,
    work: work.data,
    cover,
    chapters: chapters.map(({ number, title, name }) => ({ number, title, file: `chapters/${name}.json` })),
  };
  return [
    { path: "manifest.json", text: JSON.stringify(manifest, null, 2) },
    ...chapters.map(({ name, document }) => ({
      path: `chapters/${name}.json`,
      text: JSON.stringify(document),
    })),
    ...(cover && work.cover ? [{ path: cover, asset: work.cover }] : []),
    ...media.list(),
  ];
}
