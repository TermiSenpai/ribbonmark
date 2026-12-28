import { stringify } from "yaml";
import { chapterToMarkdown } from "./markdown.ts";
import { type ExportedFile, type ExportedWork, extensionOf, MediaFiles, withPaths } from "./work.ts";

/** The folder that an author would write by hand, and that the app can read as a linked folder. */
export function workToMarkdown(work: ExportedWork): ExportedFile[] {
  const media = new MediaFiles(work.assets, "media");
  const chapters = withPaths(work, media).map(({ name, title, document }): ExportedFile => {
    const slug = slugOf(title ?? "");
    return {
      path: `${name}${slug ? `-${slug}` : ""}.md`,
      text: chapterToMarkdown({ title, document }, ({ src }) => src),
    };
  });
  const data = Object.fromEntries(
    Object.entries(work.data).filter(([, value]) => value !== null && value !== "" && !isEmptyList(value)),
  );
  return [
    { path: "work.yaml", text: stringify(data, { lineWidth: 0 }) },
    ...(work.cover ? [{ path: `cover.${extensionOf(work.assets.get(work.cover))}`, asset: work.cover }] : []),
    ...chapters,
    ...media.list(),
  ];
}

const isEmptyList = (value: unknown) => Array.isArray(value) && value.length === 0;

const slugOf = (title: string) =>
  title
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");
