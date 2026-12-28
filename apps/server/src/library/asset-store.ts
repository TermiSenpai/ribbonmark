import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, rename, rm, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import type { Db } from "../db/database.ts";
import { assets, sourceFiles } from "../db/schema.ts";
import { createId } from "../ids.ts";
import type { FileInfo } from "./work-folder.ts";

// Its cache keeps files open, and Windows then stops the writer from replacing or deleting them.
sharp.cache(false);

export type Asset = typeof assets.$inferSelect;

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
  still = (asset: Asset) => (asset.animated ? this.version(asset, "still") : Promise.resolve(null));

  /** The picture made smaller, for covers and lists. Null for what is not a picture. */
  sized = (asset: Asset, width: number) =>
    asset.mime.startsWith("image/") ? this.version(asset, `w${width}`, width) : Promise.resolve(null);

  /** A copy in another size or format, made the first time it is asked for. */
  private async version(asset: Asset, name: string, width?: number): Promise<string | null> {
    const path = `${this.location(asset)}.${name}`;
    if (await stat(join(this.folder, path)).catch(() => null)) return path;
    const started = this.making.get(path);
    if (started) return started;
    const made = this.make(asset, path, width).finally(() => this.making.delete(path));
    this.making.set(path, made);
    return made;
  }

  private async make(asset: Asset, path: string, width?: number): Promise<string | null> {
    const temporary = join(this.folder, `${createId()}.tmp`);
    try {
      await sharp(join(this.folder, this.location(asset)))
        .rotate()
        .resize(width ? { width, withoutEnlargement: true } : {})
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

  private async copy(from: string): Promise<string> {
    await mkdir(this.folder, { recursive: true });
    const temporary = join(this.folder, `${createId()}.tmp`);
    try {
      await copyFile(from, temporary);
      const hash = createHash("sha256");
      for await (const chunk of createReadStream(temporary)) hash.update(chunk as Buffer);
      const sha256 = hash.digest("hex");
      const target = join(this.folder, this.location({ sha256 }));
      if (!(await stat(target).catch(() => null))) {
        await mkdir(join(target, ".."), { recursive: true });
        await rename(temporary, target);
      }
      return sha256;
    } finally {
      await rm(temporary, { force: true });
    }
  }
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
