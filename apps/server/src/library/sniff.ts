import type { UploadedAsset } from "@app/api-contract";

export type FileType = { kind: UploadedAsset["kind"]; mime: string };

/** Bytes that are enough to tell what a file is. */
export const HEAD_BYTES = 4096;

/** Tells what a file is by its first bytes. Its name, and what the browser says, can be anything. */
export function sniff(head: Buffer): FileType | null {
  const at = (offset: number, text: string) =>
    head.subarray(offset, offset + text.length).toString("latin1") === text;
  const bytes = (...values: number[]) => values.every((value, index) => head[index] === value);
  const image = (mime: string): FileType => ({ kind: "image", mime });
  const audio = (mime: string): FileType => ({ kind: "audio", mime });

  if (bytes(0x89, 0x50, 0x4e, 0x47)) return image("image/png");
  if (bytes(0xff, 0xd8, 0xff)) return image("image/jpeg");
  if (at(0, "GIF8")) return image("image/gif");
  if (at(0, "RIFF")) return at(8, "WEBP") ? image("image/webp") : at(8, "WAVE") ? audio("audio/wav") : null;
  if (at(4, "ftyp")) {
    const brand = head.subarray(8, 12).toString("latin1");
    if (brand === "avif" || brand === "avis") return image("image/avif");
    if (/^(?:hei|hev|mif|msf)/.test(brand)) return null;
    if (/^M4[AB]/.test(brand)) return audio("audio/mp4");
    return { kind: "video", mime: brand === "qt  " ? "video/quicktime" : "video/mp4" };
  }
  if (bytes(0x1a, 0x45, 0xdf, 0xa3)) return { kind: "video", mime: "video/webm" };
  if (at(0, "OggS")) return audio("audio/ogg");
  if (at(0, "fLaC")) return audio("audio/flac");
  if (at(0, "ID3")) return audio("audio/mpeg");
  if (head[0] === 0xff && (head[1]! & 0xe0) === 0xe0) {
    return audio((head[1]! & 0x06) === 0 ? "audio/aac" : "audio/mpeg");
  }
  if (/^\uFEFF?WEBVTT(?:\s|$)/.test(head.subarray(0, 16).toString("utf8"))) {
    return { kind: "captions", mime: "text/vtt; charset=utf-8" };
  }
  return null;
}
