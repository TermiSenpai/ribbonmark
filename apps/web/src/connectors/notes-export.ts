import type { Annotation } from "@app/api-contract";
import type { TFunction } from "i18next";
import { chapterName } from "./library.ts";

const plain = (text: string) => text.replace(/[\\`*_[\]<>#]/g, "\\$&");
const quoted = (text: string) =>
  text
    .split("\n")
    .map((line) => `> ${plain(line)}`)
    .join("\n>\n");

/** Grouped by work and chapter, in the order they arrive. */
export function notesToMarkdown(notes: readonly Annotation[], t: TFunction): string {
  const parts: string[] = [];
  let workId = "";
  let chapterId = "";
  for (const note of notes) {
    if (note.workId !== workId) parts.push(`# ${plain(note.workTitle)}`);
    if (note.workId !== workId || note.chapterId !== chapterId)
      parts.push(`## ${plain(chapterName({ number: note.chapterNumber, title: note.chapterTitle }, t))}`);
    ({ workId, chapterId } = note);
    const { quote } = note.anchor;
    if (note.kind === "bookmark") {
      const place = quote ? `«${plain(quote.replaceAll("\n", " "))}»` : t("notes.image");
      parts.push(`- ${t("notes.bookmarkAt", { place })}`);
    } else {
      parts.push(quoted(quote));
      if (note.note) parts.push(plain(note.note));
    }
    if (!note.located || !note.chapterAvailable) parts.push(`(${t("notes.lost")})`);
  }
  return `${parts.join("\n\n")}\n`;
}

export function notesToJson(notes: readonly Annotation[], now = new Date()): string {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: now.toISOString(),
      notes: notes.map((note) => ({
        work: note.workTitle,
        chapter: { number: note.chapterNumber, title: note.chapterTitle },
        kind: note.kind,
        color: note.color,
        quote: note.anchor.quote,
        note: note.note,
        located: note.located,
        createdAt: note.createdAt,
        updatedAt: note.updatedAt,
      })),
    },
    null,
    2,
  );
}

export function download(name: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  // Some browsers read it after the click returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
