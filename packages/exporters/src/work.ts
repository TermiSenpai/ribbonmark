import {
  type ContentDocument,
  type Media,
  mapMedia,
  type ReadingDirection,
  type ReadingProfile,
  type WorkKind,
  type WorkStatus,
} from "@app/content";

export type ExportedAsset = { id: string; mime: string };

export type ExportedWork = {
  id: string;
  updatedAt: Date;
  data: {
    title: string;
    originalTitle: string | null;
    authors: string[];
    language: string;
    kind: WorkKind;
    readingProfile: ReadingProfile;
    readingDirection: ReadingDirection;
    status: WorkStatus;
    synopsis: string;
    genres: string[];
    tags: string[];
    contentWarnings: string[];
    series: string | null;
    seriesNumber: number | null;
    year: number | null;
    ageRating: string | null;
  };
  /** Id of an asset. */
  cover: string | null;
  chapters: { number: string; title: string | null; document: ContentDocument }[];
  assets: ReadonlyMap<string, ExportedAsset>;
};

/** A file to write: a text, or a stored asset that has to be copied as it is. */
export type ExportedFile = { path: string } & ({ text: string } | { asset: string });

const extensions: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/flac": "flac",
  "text/vtt": "vtt",
};

export const mimeOf = ({ mime }: ExportedAsset) => mime.split(";")[0]!.trim();

export const extensionOf = (asset: ExportedAsset | undefined) =>
  (asset && extensions[mimeOf(asset)]) ?? "bin";

/** Every file of the chapters, once, and where to find it. A still and its captions have the name of their video. */
export class MediaFiles {
  readonly files = new Map<string, string>();
  private readonly names = new Map<string, string>();
  private readonly assets: ExportedWork["assets"];
  private readonly folder: string;

  constructor(assets: ExportedWork["assets"], folder: string) {
    this.assets = assets;
    this.folder = folder;
  }

  add(media: Media, name: string): Media {
    const companions = media.kind === "video" ? [media.poster, media.captions] : [];
    const key = JSON.stringify([media.src, ...companions]);
    const base = this.names.get(key) ?? name;
    this.names.set(key, base);
    const file = (id: string) => {
      const path = `${this.folder}/${base}.${extensionOf(this.assets.get(id))}`;
      this.files.set(path, id);
      return path;
    };
    const src = file(media.src);
    if (media.kind !== "video") return { ...media, src };
    const { poster, captions, ...rest } = media;
    return {
      ...rest,
      src,
      ...(poster && this.assets.has(poster) ? { poster: file(poster) } : {}),
      ...(captions && this.assets.has(captions) ? { captions: file(captions) } : {}),
    };
  }

  list(): ExportedFile[] {
    return [...this.files].map(([path, asset]) => ({ path, asset }));
  }
}

/** Chapters with the paths of their files instead of their ids. What has no file is left out of the names. */
export function withPaths(work: ExportedWork, media: MediaFiles) {
  const digits = Math.max(3, ...work.chapters.map(({ number }) => number.split(".")[0]!.length));
  return work.chapters.map((chapter) => {
    let count = 0;
    const [whole = "", part] = chapter.number.split(".");
    const name = whole.padStart(digits, "0") + (part ? `.${part}` : "");
    const document = mapMedia(chapter.document, (item) => media.add(item, `${name}-${++count}`));
    return { ...chapter, name, document };
  });
}
