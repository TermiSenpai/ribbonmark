import type { CalloutKind } from "@app/content";
import {
  AudioLines,
  Captions,
  ChevronsDownUp,
  CodeXml,
  EyeOff,
  Feather,
  Film,
  Heading2,
  Heading3,
  Heading4,
  Image,
  Images,
  List,
  ListOrdered,
  type LucideIcon,
  Mail,
  MessageCircle,
  Minus,
  PenLine,
  Quote,
  SquareTerminal,
  Superscript,
  Table,
} from "lucide-react";
import type { ChapterEditor } from "./chapter-editor.ts";
import {
  insertBlock,
  insertFootnote,
  insertTable,
  setTextType,
  toggleCallout,
  toggleList,
  toggleQuote,
} from "./commands.ts";
import { type EditorLabels, type Insertion, insertions } from "./labels.ts";

export type FileKind = "image" | "gallery" | "video" | "audio";
export const accepts: Record<FileKind | "captions", string> = {
  image: "image/jpeg,image/png,image/webp,image/avif,image/gif",
  gallery: "image/jpeg,image/png,image/webp,image/avif,image/gif",
  video: "video/mp4,video/webm",
  audio: "audio/mpeg,audio/mp4,audio/ogg,audio/wav,audio/flac,audio/opus,.mp3,.m4a,.opus,.flac",
  captions: ".vtt,text/vtt",
};

export const insertionIcons: Record<Insertion, LucideIcon> = {
  heading2: Heading2,
  heading3: Heading3,
  heading4: Heading4,
  image: Image,
  gallery: Images,
  video: Film,
  audio: AudioLines,
  quote: Quote,
  bulletList: List,
  orderedList: ListOrdered,
  sceneBreak: Minus,
  footnote: Superscript,
  verse: Feather,
  table: Table,
  letter: Mail,
  chat: MessageCircle,
  system: SquareTerminal,
  "author-note": PenLine,
  spoiler: EyeOff,
  details: ChevronsDownUp,
  code: CodeXml,
};
export const captionsIcon = Captions;

const isFileKind = (name: Insertion): name is FileKind =>
  name === "image" || name === "gallery" || name === "video" || name === "audio";

/** Puts one of them where the cursor is. The ones that need a file ask for it first. */
export function insert(
  editor: ChapterEditor,
  name: Insertion,
  createId: () => string,
  pickFiles: (kind: FileKind) => void,
) {
  if (isFileKind(name)) return pickFiles(name);
  switch (name) {
    case "heading2":
    case "heading3":
    case "heading4":
      return editor.perform(setTextType("heading", { level: Number(name.at(-1)) }));
    case "quote":
      return editor.perform(toggleQuote);
    case "bulletList":
    case "orderedList":
      return editor.perform(toggleList(name === "orderedList"));
    case "sceneBreak":
      return editor.perform(insertBlock({ type: "sceneBreak" }));
    case "footnote":
      return editor.perform(insertFootnote(createId));
    case "verse":
      return editor.perform(setTextType("verse"));
    case "code":
      return editor.perform(setTextType("codeBlock"));
    case "table":
      return editor.perform(insertTable(3, 3));
    default:
      return editor.perform(toggleCallout(name satisfies CalloutKind));
  }
}

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The ones whose name, or another word for them, starts like what was typed. */
export function findInsertions(query: string, labels: EditorLabels): Insertion[] {
  const wanted = plain(query.trim());
  return insertions.filter((name) => {
    const words = plain(`${labels.insertions[name]} ${labels.insertionWords[name] ?? ""}`);
    return ` ${words}`.includes(` ${wanted}`);
  });
}
