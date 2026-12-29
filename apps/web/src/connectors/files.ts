const kinds = {
  image: /\.(?:png|jpe?g|gif|webp|avif|svg)$/i,
  video: /\.(?:mp4|webm|mov|m4v)$/i,
  audio: /\.(?:mp3|m4a|aac|ogg|opus|wav|flac)$/i,
  captions: /\.(?:vtt|srt)$/i,
};
export type FileKind = keyof typeof kinds | "text";

export const fileKind = (path: string): FileKind =>
  (Object.keys(kinds) as (keyof typeof kinds)[]).find((kind) => kinds[kind].test(path)) ?? "text";

const units = ["byte", "kilobyte", "megabyte", "gigabyte"] as const;

export function sizeText(bytes: number, language: string): string {
  const step = Math.min(units.length - 1, bytes < 1 ? 0 : Math.floor(Math.log(bytes) / Math.log(1000)));
  const value = bytes / 1000 ** step;
  const text = new Intl.NumberFormat(language, {
    style: "unit",
    unit: units[step]!,
    unitDisplay: "short",
    maximumFractionDigits: value < 10 && step > 1 ? 1 : 0,
  }).format(value);
  // A line never ends between the number and its unit.
  return text.replaceAll(" ", "\u00a0");
}
