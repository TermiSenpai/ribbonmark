import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { copyFile, mkdir, rename, rm, stat, utimes } from "node:fs/promises";
import { extname, join } from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { MAX_PICTURE_BYTES, sliceHeight, type UploadedAsset } from "@app/api-contract";
import { and, eq } from "drizzle-orm";
import sharp, { type Sharp } from "sharp";
import type { Db, Transaction } from "../db/database.ts";
import { assets, sourceFiles } from "../db/schema.ts";
import { createId } from "../ids.ts";
import { Refusal } from "../refusal.ts";
import { HEAD_BYTES, sniff } from "./sniff.ts";
import type { FileInfo } from "./work-folder.ts";

// Its cache keeps files open, and Windows then stops the writer from replacing or deleting them.
sharp.cache(false);

export type Asset = typeof assets.$inferSelect;

/** A file that is kept, before it belongs to any work. */
export type StoredFile = Pick<Asset, "sha256" | "mime" | "size" | "width" | "height" | "animated"> & {
  kind: UploadedAsset["kind"];
};

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".oga": "audio/ogg",
  ".opus": "audio/ogg",
  ".wav": "audio/wav",
  ".flac": "audio/flac",
  ".vtt": "text/vtt; charset=utf-8",
};

/** Copies of the media of every work, stored by content. */
export class AssetStore {
  private readonly db: Db;
  private readonly folder: string;
  /** Versions being made: a second one asked for meanwhile waits for the first. */
  private readonly making = new Map<string, Promise<string | null>>();

  constructor(db: Db, dataDir: string) {
    this.db = db;
    this.folder = join(dataDir, "media");
  }

  /** Path of the stored copy, relative to `root`. */
  location = (asset: Pick<Asset, "sha256">) => `${asset.sha256.slice(0, 2)}/${asset.sha256}`;
  get root() {
    return this.folder;
  }

  find(id: string): Asset | undefined {
    return this.db.select().from(assets).where(eq(assets.id, id)).get();
  }

  /** First frame of an animation, for when it is not playing. Null for anything else. */
  still = (asset: Asset) =>
    asset.animated ? this.version(asset, "still", (picture) => picture) : Promise.resolve(null);

  /** The picture made smaller, for covers and lists. Null for what is not a picture. */
  sized = (asset: Asset, width: number) =>
    asset.mime.startsWith("image/")
      ? this.version(asset, `w${width}`, (picture) => picture.resize({ width, withoutEnlargement: true }))
      : Promise.resolve(null);

  /** Part of a very tall picture, which not every device can open whole. Null after the last one. */
  slice = ({ width, height, ...asset }: Asset, index: number) => {
    const top = index * sliceHeight;
    if (!width || !height || top >= height || !asset.mime.startsWith("image/")) return Promise.resolve(null);
    const part = { left: 0, top, width, height: Math.min(sliceHeight, height - top) };
    return this.version(asset, `s${index}`, (picture) => picture.extract(part));
  };

  /** A copy in another size or format, made the first time it is asked for. */
  private async version(
    asset: Pick<Asset, "sha256">,
    name: string,
    change: (picture: Sharp) => Sharp,
  ): Promise<string | null> {
    const path = `${this.location(asset)}.${name}`;
    if (await stat(join(this.folder, path)).catch(() => null)) return path;
    const started = this.making.get(path);
    if (started) return started;
    const made = this.make(asset, path, change).finally(() => this.making.delete(path));
    this.making.set(path, made);
    return made;
  }

  private async make(
    asset: Pick<Asset, "sha256">,
    path: string,
    change: (picture: Sharp) => Sharp,
  ): Promise<string | null> {
    const temporary = join(this.folder, `${createId()}.tmp`);
    try {
      await change(sharp(join(this.folder, this.location(asset))).rotate())
        .webp({ quality: 85 })
        .toFile(temporary);
      await rename(temporary, join(this.folder, path));
      return path;
    } catch {
      return null;
    } finally {
      await rm(temporary, { force: true });
    }
  }

  /** Returns the asset for a file of a work, copying it only if it is new or has changed. */
  async fromFile(workId: string, file: FileInfo): Promise<Asset | null> {
    const mime = MIME[extname(file.path).toLowerCase()];
    if (!mime || file.size === 0) return null;

    const known = this.db
      .select()
      .from(sourceFiles)
      .innerJoin(assets, eq(assets.id, sourceFiles.assetId))
      .where(and(eq(sourceFiles.workId, workId), eq(sourceFiles.path, file.path)))
      .get();
    if (known?.source_files.size === file.size && known.source_files.modifiedMs === file.modifiedMs) {
      return known.assets;
    }

    const image = mime.startsWith("image/") ? await measure(file.realPath) : null;
    // A picture that cannot be opened is probably still being written.
    if (mime.startsWith("image/") && !image) return known?.assets ?? null;

    const sha256 = await this.copy(file.realPath);
    const same = and(eq(assets.workId, workId), eq(assets.sha256, sha256));
    this.db
      .insert(assets)
      .values({
        id: createId(),
        workId,
        sha256,
        mime,
        size: file.size,
        width: image?.width ?? null,
        height: image?.height ?? null,
        animated: image?.animated ?? false,
        createdAt: new Date(),
      })
      .onConflictDoNothing()
      .run();
    const asset = this.db.select().from(assets).where(same).get()!;
    const source = { size: file.size, modifiedMs: file.modifiedMs, assetId: asset.id };
    this.db
      .insert(sourceFiles)
      .values({ workId, path: file.path, ...source })
      .onConflictDoUpdate({ target: [sourceFiles.workId, sourceFiles.path], set: source })
      .run();
    return asset;
  }

  /** Keeps a file sent to a work, if it is something that a chapter can show. */
  async receive(workId: string, file: Readable, limit: number): Promise<UploadedAsset> {
    const stored = await this.put(file, limit);
    const { kind, width, height, animated } = stored;
    return {
      kind,
      src: addAsset(this.db, workId, createId(), stored),
      ...(width && height ? { width, height } : {}),
      ...(animated ? { animated: true } : {}),
    };
  }

  /** Keeps a file that a chapter can show. Until a work has it, the cleaning can take it away. */
  async put(file: Readable, limit: number): Promise<StoredFile> {
    await mkdir(this.folder, { recursive: true });
    const temporary = join(this.folder, `${createId()}.tmp`);
    try {
      const hash = createHash("sha256");
      let size = 0;
      let head = Buffer.alloc(0);
      const measured = async function* (source: AsyncIterable<Buffer>) {
        for await (const chunk of source) {
          size += chunk.length;
          if (size > limit) throw new Refusal("file.tooLarge");
          if (head.length < HEAD_BYTES) head = Buffer.concat([head, chunk]).subarray(0, HEAD_BYTES);
          hash.update(chunk);
          yield chunk;
        }
      };
      await pipeline(file, measured, createWriteStream(temporary));

      const type = sniff(head);
      if (!type) throw new Refusal("file.unsupported");
      const isPicture = type.kind === "image";
      if (isPicture && size > MAX_PICTURE_BYTES) throw new Refusal("file.tooLarge");
      const image = isPicture ? await measure(temporary) : null;
      if (isPicture && !image) throw new Refusal("file.unsupported");

      const sha256 = hash.digest("hex");
      await this.keep(temporary, sha256);
      return {
        ...type,
        sha256,
        size,
        width: image?.width ?? null,
        height: image?.height ?? null,
        animated: image?.animated ?? false,
      };
    } finally {
      await rm(temporary, { force: true });
    }
  }

  /** Keeps a copy of any file, and says the name that it has by its content. */
  async copy(from: string): Promise<string> {
    await mkdir(this.folder, { recursive: true });
    const temporary = join(this.folder, `${createId()}.tmp`);
    try {
      await copyFile(from, temporary);
      const hash = createHash("sha256");
      for await (const chunk of createReadStream(temporary)) hash.update(chunk as Buffer);
      const sha256 = hash.digest("hex");
      await this.keep(temporary, sha256);
      return sha256;
    } finally {
      await rm(temporary, { force: true });
    }
  }

  /** Gives a finished file its place, unless the same one is already there. */
  private async keep(temporary: string, sha256: string) {
    const target = join(this.folder, this.location({ sha256 }));
    if (!(await stat(target).catch(() => null))) {
      await mkdir(join(target, ".."), { recursive: true });
      await rename(temporary, target);
    }
    // A copy keeps the date of its original. The cleaning only takes files that have been here for a while.
    const now = new Date();
    await utimes(target, now, now);
  }
}

/** Gives a kept file to a work. When the work already had it, says which one it is. */
export function addAsset(db: Db | Transaction, workId: string, id: string, file: StoredFile): string {
  const { kind: _, ...values } = file;
  const createdAt = new Date();
  const [asset] = db
    .insert(assets)
    .values({ id, workId, ...values, createdAt })
    // It is new again: nobody had time to use it in the text yet.
    .onConflictDoUpdate({ target: [assets.workId, assets.sha256], set: { createdAt } })
    .returning({ id: assets.id })
    .all();
  return asset!.id;
}

async function measure(path: string) {
  try {
    const { width, height, pages, orientation } = await sharp(path).metadata();
    if (!width || !height) return null;
    const turned = (orientation ?? 1) >= 5;
    return { width: turned ? height : width, height: turned ? width : height, animated: (pages ?? 1) > 1 };
  } catch {
    return null;
  }
}
