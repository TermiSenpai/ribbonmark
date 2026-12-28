import { workToEpub } from "./epub.ts";
import { workToMarkdown } from "./markdown-folder.ts";
import type { ExportedFile, ExportedWork } from "./work.ts";
import { workToPackage } from "./work-package.ts";

export * from "./markdown.ts";
export type { ExportedAsset, ExportedFile, ExportedWork } from "./work.ts";

export const exportFormats = ["epub", "markdown", "package"] as const;
export type ExportFormat = (typeof exportFormats)[number];

const formats: Record<ExportFormat, (work: ExportedWork) => ExportedFile[]> = {
  epub: workToEpub,
  markdown: workToMarkdown,
  package: workToPackage,
};

/** The files of a work, in the order in which they have to be written. */
export const exportWork = (work: ExportedWork, format: ExportFormat): ExportedFile[] => formats[format](work);
