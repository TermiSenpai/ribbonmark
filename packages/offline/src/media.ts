const MEDIA = "/api/assets/";
/** Widths in which the server gives a picture, as in the contract. */
export const savedWidths = [160, 320, 640, 1280] as const;

export const isMedia = (path: string) => path.startsWith(MEDIA);

/** Other versions of the same file that can take its place, the best ones first. */
export function standInsOf(path: string): string[] {
  const [id = "", version, detail] = path.slice(MEDIA.length).split("/");
  const whole = MEDIA + id;
  const sized = (width: number) => `${whole}/size/${width}`;
  const biggestFirst = savedWidths.toReversed().map(sized);
  if (version === undefined || version === "still") return biggestFirst;
  if (version !== "size") return [];
  const width = Number(detail);
  return [
    ...savedWidths.filter((other) => other > width).map(sized),
    whole,
    ...savedWidths
      .filter((other) => other < width)
      .toReversed()
      .map(sized),
  ];
}

/** Players ask for a video in parts, and the ones of Apple do not take it in any other way. */
export async function partOf(whole: Response, range: string | null): Promise<Response> {
  const match = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (match[1] === "" && match[2] === "")) return whole;
  const file = await whole.blob();
  const [, first, last] = match;
  const start = first === "" ? Math.max(0, file.size - Number(last)) : Number(first);
  const end = first === "" || last === "" ? file.size - 1 : Math.min(Number(last), file.size - 1);
  if (start > end)
    return new Response(null, { status: 416, headers: { "content-range": `bytes */${file.size}` } });
  return new Response(file.slice(start, end + 1), {
    status: 206,
    headers: {
      "content-type": whole.headers.get("content-type") ?? "application/octet-stream",
      "content-range": `bytes ${start}-${end}/${file.size}`,
      "content-length": String(end - start + 1),
      "accept-ranges": "bytes",
    },
  });
}
