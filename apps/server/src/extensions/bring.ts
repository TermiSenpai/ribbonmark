import type { WorkInput } from "@app/api-contract";
import type { Given } from "@app/extension-sdk";
import type { TextWithMedia } from "@app/extension-sdk/page-media";
import type { ImportSource } from "../db/schema.ts";
import { Refusal } from "../refusal.ts";
import type { Extensions } from "./extensions.ts";

/** Where what is brought is left, with the names that the reading of files expects. */
export type Basket = {
  write(name: string, text: string): Promise<void>;
  /** `get` leaves a file in the place of the disk that it is told, and says how it is called. */
  add(get: (path: string) => Promise<string>): Promise<string>;
};
type Options = {
  extensions: Extensions;
  source: ImportSource;
  basket: Basket;
  maxBytes: number;
  signal: AbortSignal;
  onProgress: (part: number) => void;
};

const AT_ONCE = 4;
const ENDINGS: Record<string, string> = {
  "application/epub+zip": "epub",
  "application/pdf": "pdf",
  "application/vnd.comicbook+zip": "cbz",
  "application/x-cbz": "cbz",
  "application/zip": "zip",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "text/plain": "txt",
  "text/markdown": "md",
  "text/html": "html",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/ogg": "ogg",
};
const KNOWN = new Set([
  ...Object.values(ENDINGS),
  "jpeg",
  "markdown",
  "htm",
  "opus",
  "wav",
  "flac",
  "mov",
  "m4v",
]);
const endingOf = (name: string) => /\.([a-z0-9]{2,8})$/i.exec(name)?.[1]?.toLowerCase() ?? "";

/** Fetches a work from a catalog as the files that somebody would have sent. */
export async function bringWork(options: Options) {
  if (options.source.file) await bringFile(options, options.source.file);
  else await bringChapters(options);
}

async function bringFile(
  { extensions, source, basket, maxBytes, signal }: Options,
  file: { name: string; url: string },
) {
  await basket.add(async (path) => {
    const { mime } = await extensions.download(source.extensionId, { url: file.url, path, maxBytes }, signal);
    const ending = ENDINGS[mime ?? ""];
    // What it is called says it better than what its server says, that many times is nothing.
    return KNOWN.has(endingOf(file.name)) || !ending ? safe(file.name) : `${safe(file.name)}.${ending}`;
  });
}

async function bringChapters({ extensions, source, basket, maxBytes, signal, onProgress }: Options) {
  const { extensionId, work, chapters, addTo } = source;
  const folder = safe(source.title);
  const about = addTo ? null : await extensions.call(extensionId, "getWork", { work });
  const fetchTo = (name: string, url: string) =>
    basket
      .add(async (path) => {
        const { mime } = await extensions.download(extensionId, { url, path, maxBytes }, signal);
        return `${name}.${ENDINGS[mime ?? ""] ?? (endingOf(new URL(url).pathname) || "jpg")}`;
      })
      .catch((error) => {
        // A picture that is missing is not reason enough to go without the work. The review tells it.
        if (signal.aborted || !(error instanceof Refusal)) throw error;
        return `${name}.jpg`;
      });

  let isPictorial = false;
  for (const [index, { id, title }] of chapters.entries()) {
    signal.throwIfAborted();
    const chapter = await extensions.call(extensionId, "getChapter", { work, chapter: id });
    isPictorial ||= index === 0 && "pages" in chapter;
    const number = String(index + 1).padStart(5, "0");
    const { html, media, heading } = asText(chapter);
    const names: string[] = [];
    const step = (part: number) => onProgress((index + part) / chapters.length);
    for (let start = 0; start < media.length; start += AT_ONCE) {
      signal.throwIfAborted();
      const some = media.slice(start, start + AT_ONCE);
      names.push(
        ...(await Promise.all(
          some.map((url, offset) => fetchTo(`${folder}/media/${number}-${start + offset + 1}`, url)),
        )),
      );
      step(names.length / media.length);
    }
    const text = html.replace(/="media:(\d+)"/g, (_, place: string) => {
      const name = names[Number(place)];
      return `="${name ? encodeURI(name.slice(folder.length + 1)) : ""}"`;
    });
    // The name that the list gives is its title, unless the text opens with the same one.
    const opening = title && !isSame(title, heading ?? "") ? `<h1>${asHtml(title)}</h1>` : "";
    await basket.write(
      `${folder}/${number}.html`,
      `<!doctype html><html><head><meta charset="utf-8"><title>${asHtml(title)}</title></head><body>${opening}${text}</body></html>`,
    );
    step(1);
  }
  if (about?.cover) await fetchTo(`${folder}/cover`, about.cover);
  await basket.write(`${folder}/work.yaml`, JSON.stringify(about ? dataOf(about, isPictorial, source) : {}));
}

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const isSame = (one: string, other: string) =>
  other !== "" && (plain(one).includes(plain(other)) || plain(other).includes(plain(one)));

function asText(chapter: Given["getChapter"]): TextWithMedia {
  if ("html" in chapter) return chapter;
  const pictures = chapter.pages.map((_, index) => `<p><img src="media:${index}" alt=""></p>`);
  return { html: pictures.join(""), media: chapter.pages, heading: null };
}

function dataOf(work: Given["getWork"], isPictorial: boolean, { follow }: ImportSource): Partial<WorkInput> {
  const { title, authors, synopsis, language, tags } = work;
  return {
    title,
    authors,
    synopsis,
    tags,
    kind: work.kind ?? (isPictorial ? "comic" : "novel"),
    status: work.status ?? (follow ? "ongoing" : "completed"),
    ...(language && { language }),
  };
}

const asHtml = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

/** As the name of a file or of a folder, whatever it was. */
const safe = (name: string) =>
  name
    .normalize("NFC")
    .replace(/[\\/:*?"<>|%#]|\p{Cc}/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "")
    .slice(0, 120) || "obra";
