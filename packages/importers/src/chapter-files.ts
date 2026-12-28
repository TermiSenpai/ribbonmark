export type ChapterFile = { file: string; number: string };

const NUMBERED = /^(\d+(?:\.\d+)?)(?:[-_ .].*)?\.md$/i;

/**
 * Picks the chapters of an author folder. The number that opens the file name sets the order.
 * If no file has one, every Markdown file counts, in alphabetical order.
 */
export function chapterFilesInOrder(files: readonly string[]): ChapterFile[] {
  const numbered = files.flatMap((file) => {
    const match = NUMBERED.exec(file);
    return match ? [{ file, number: String(Number(match[1])) }] : [];
  });
  if (numbered.length > 0) {
    return numbered.sort((a, b) => Number(a.number) - Number(b.number) || a.file.localeCompare(b.file));
  }
  return files
    .filter((file) => /\.md$/i.test(file))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((file, index) => ({ file, number: String(index + 1) }));
}
