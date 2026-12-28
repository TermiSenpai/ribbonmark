import type { Media } from "@app/content";

const KINDS: Record<string, Media["kind"]> = {
  png: "image",
  jpg: "image",
  jpeg: "image",
  webp: "image",
  avif: "image",
  gif: "image",
  mp4: "video",
  m4v: "video",
  webm: "video",
  mov: "video",
  mp3: "audio",
  m4a: "audio",
  ogg: "audio",
  oga: "audio",
  opus: "audio",
  wav: "audio",
  flac: "audio",
};

const extension = (path: string) => /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? "";

export const mediaKind = (path: string): Media["kind"] | undefined => KINDS[extension(path)];
export const isGif = (path: string) => extension(path) === "gif";
export const isRemote = (url: string) => /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url);

/** Files that go with a video because they have its name: a still picture and its captions. */
export function videoCompanions(path: string): { posters: string[]; captions: string } {
  const base = path.slice(0, -extension(path).length);
  return { posters: ["jpg", "jpeg", "png", "webp"].map((type) => base + type), captions: `${base}vtt` };
}

/** Path inside the work folder, or null when it points outside. */
export function workPath(url: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    decoded = url;
  }
  const parts: string[] = [];
  for (const part of decoded.replaceAll("\\", "/").split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") return null;
    parts.push(part);
  }
  return decoded.startsWith("/") || parts.length === 0 ? null : parts.join("/");
}
