import { createReadStream } from "node:fs";
import { join } from "node:path";
import type { Readable } from "node:stream";
import type { ExportFormat } from "@app/api-contract";
import type { ReadingProfile, WorkKind, WorkStatus } from "@app/content";
import { type ExportedWork, exportWork } from "@app/exporters";
import { and, asc, eq, isNull } from "drizzle-orm";
import yazl from "yazl";
import type { Db } from "./db/database.ts";
import { assets, chapterRevisions, chapters, works } from "./db/schema.ts";
import type { AssetStore } from "./library/asset-store.ts";
import { Refusal } from "./refusal.ts";

/** A work as a file to take somewhere else, with what can be read in it. It is written while it is sent. */
export function exportedFile(db: Db, store: AssetStore, workId: string, format: ExportFormat): Readable {
  const row = db
    .select()
    .from(works)
    .where(and(eq(works.id, workId), isNull(works.removedAt)))
    .get();
  if (!row) throw new Refusal("notFound");
  const texts = db
    .select({ chapter: chapters, revision: chapterRevisions })
    .from(chapters)
    .innerJoin(
      chapterRevisions,
      and(eq(chapterRevisions.chapterId, chapters.id), eq(chapterRevisions.revision, chapters.revision)),
    )
    .where(and(eq(chapters.workId, workId), isNull(chapters.removedAt)))
    .orderBy(asc(chapters.sort))
    .all();
  const files = new Map(
    db
      .select()
      .from(assets)
      .where(eq(assets.workId, workId))
      .all()
      .map((asset) => [asset.id, asset]),
  );
  const { id, coverAssetId, createdAt, removedAt: _, kind, readingProfile, status, ...data } = row;
  const work: ExportedWork = {
    id,
    updatedAt: new Date(Math.max(+createdAt, ...texts.map(({ revision }) => +revision.createdAt))),
    data: {
      ...data,
      kind: kind as WorkKind,
      readingProfile: readingProfile as ReadingProfile,
      status: status as WorkStatus,
    },
    cover: coverAssetId,
    chapters: texts.map(({ chapter: { number, title }, revision: { document } }) => ({
      number,
      title,
      document,
    })),
    assets: files,
  };

  const zip = new yazl.ZipFile();
  const output = zip.outputStream as Readable;
  // A file that is missing cuts the download, so that half a work is never taken for a whole one.
  zip.on("error", (error: Error) => output.destroy(error));
  for (const file of exportWork(work, format)) {
    if ("text" in file) {
      // The type of an EPUB has to be readable without opening it.
      zip.addBuffer(Buffer.from(file.text), file.path, { compress: file.path !== "mimetype" });
      continue;
    }
    const asset = files.get(file.asset);
    if (!asset) continue;
    const path = join(store.root, store.location(asset));
    zip.addReadStreamLazy(file.path, { compress: false, size: asset.size }, (send) =>
      send(null, createReadStream(path)),
    );
  }
  zip.end();
  return output;
}
