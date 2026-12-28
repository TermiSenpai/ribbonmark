import type { ContentDocument } from "@app/content";
import type { ImportWarning } from "./warnings.ts";
import type { WorkMetadata } from "./work.ts";

export type ImportFormat = "epub" | "docx" | "markdown" | "html" | "text" | "comic" | "pdf" | "package";

export type ImportedChapter = {
  title: string | null;
  /** Media sources are paths in the files that are being imported. */
  document: ContentDocument;
};

/** What a file has. Nothing is saved yet: whoever imports it decides what stays. */
export type ImportedWork = {
  format: ImportFormat;
  /** Only what the file says. */
  work: Partial<WorkMetadata>;
  cover: string | null;
  chapters: ImportedChapter[];
  warnings: ImportWarning[];
  /** Files that came written inside a page, by the path that the chapters use. */
  embedded: Map<string, Buffer>;
};

/** Files to read from, whether they come from a ZIP or were chosen one by one. */
export type FileTree = {
  readonly paths: readonly string[];
  /** Whatever the capitals: many books are written where they do not matter. */
  has(path: string): boolean;
  /** For texts. What takes more than a text can take is refused. */
  read(path: string): Promise<Buffer>;
};
