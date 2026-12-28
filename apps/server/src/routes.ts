import { Readable } from "node:stream";
import {
  activityOverviewSchema,
  activityRangeSchema,
  albumItemSchema,
  annotationInputSchema,
  annotationSchema,
  chapterSchema,
  creationSchema,
  draftInputSchema,
  draftSavedSchema,
  draftSchema,
  type ErrorCode,
  type ExportFormat,
  errorSchema,
  exportFormats,
  folderInputSchema,
  folderListSchema,
  folderPreviewSchema,
  historyEntrySchema,
  historyTextSchema,
  imageWidths,
  importDetailSchema,
  importPlanSchema,
  importSummarySchema,
  listInputSchema,
  listSchema,
  listWorksInputSchema,
  MAX_FILE_NAME,
  manuscriptSchema,
  newWorkSchema,
  personalDataResultSchema,
  personalDataSchema,
  positionInputSchema,
  preferencesSchema,
  readChaptersInputSchema,
  readerSettingsByScopeSchema,
  readerSettingsSchema,
  readTextSchema,
  refreshResultSchema,
  reviewSchema,
  searchResultSchema,
  sessionInputSchema,
  sessionSchema,
  settingsScopeSchema,
  splitInputSchema,
  trashItemSchema,
  uploadedFileSchema,
  watchedFolderSchema,
  workDetailSchema,
  workInputSchema,
  workStateInputSchema,
  workSummarySchema,
} from "@app/api-contract";
import type { ContentDocument } from "@app/content";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  deleteActivity,
  getActivity,
  listSessions,
  restoreReading,
  saveReview,
  saveSession,
  startAgain,
} from "./activity.ts";
import { deleteAnnotation, listAnnotations, saveAnnotation } from "./annotations.ts";
import { copyWork } from "./creating/copy.ts";
import {
  discardDraft,
  getDraft,
  getHistory,
  getHistoryText,
  publishChapter,
  publishWork,
  saveDraft,
} from "./creating/drafts.ts";
import { deleteFromTrash, emptyTrash, listTrash, removeWork, restoreFromTrash } from "./creating/trash.ts";
import {
  addChapter,
  createWork,
  getManuscript,
  listCreations,
  ownWork,
  removeChapter,
  reorderChapters,
  saveCover,
  saveWorkData,
} from "./creating/works.ts";
import type { Db } from "./db/database.ts";
import { exportedFile } from "./exporting.ts";
import type { Imports } from "./importing/imports.ts";
import type { AssetStore } from "./library/asset-store.ts";
import { browseFolders } from "./library/browse.ts";
import type { LinkedWorks } from "./library/linked-works.ts";
import { getAlbum, getChapter, getWork, listWorks } from "./library/queries.ts";
import { searchText } from "./library/search.ts";
import {
  deleteList,
  getLists,
  getPreferences,
  markChapters,
  saveList,
  savePreferences,
  setListWorks,
  setWorkState,
} from "./organization.ts";
import { exportPersonalData, importPersonalData } from "./personal-data.ts";
import { getReaderSettings, savePosition, saveReaderSettings } from "./reading.ts";
import { Refusal } from "./refusal.ts";

export type Services = {
  db: Db;
  store: AssetStore;
  linkedWorks: LinkedWorks;
  imports: Imports;
  userId: string;
  maxUpload: number;
};

/** Years of reading, with all its notes. */
const MAX_PERSONAL_DATA = 100 * 1024 ** 2;
/** A very long chapter, with all its format. */
const MAX_DOCUMENT = 20 * 1024 ** 2;

/** The document was checked when it was stored; checking 3,000 blocks again on every reading adds nothing. */
const storedDocument = { document: z.custom<ContentDocument>() };
const chapterResponseSchema = chapterSchema.extend(storedDocument);
const byId = z.object({ id: z.string() });
const exportTypes: Record<ExportFormat, string> = {
  epub: "application/epub+zip",
  cbz: "application/vnd.comicbook+zip",
  markdown: "application/zip",
  package: "application/zip",
};
const failure = (error: ErrorCode) => ({ error });

export async function apiRoutes(instance: FastifyInstance, services: Services) {
  const { db, store, linkedWorks, imports, userId, maxUpload } = services;
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const errors = { 400: errorSchema, 404: errorSchema };

  app.get("/health", { schema: { response: { 200: z.object({ status: z.literal("ok") }) } } }, async () => ({
    status: "ok" as const,
  }));

  app.get("/works", { schema: { response: { 200: z.array(workSummarySchema) } } }, async () =>
    listWorks(db, userId),
  );

  app.get(
    "/works/:id",
    { schema: { params: byId, response: { 200: workDetailSchema, ...errors } } },
    async ({ params }, reply) => getWork(db, userId, params.id) ?? reply.code(404).send(failure("notFound")),
  );

  /** Answers a change that has nothing to say, or that there is no such thing. */
  const done = (reply: FastifyReply, isDone: boolean) =>
    isDone ? reply.code(204).send() : reply.code(404).send(failure("notFound"));
  const changed = { 204: z.undefined(), ...errors };

  app.put(
    "/works/:id/state",
    { schema: { params: byId, body: workStateInputSchema, response: changed } },
    async ({ params, body }, reply) => done(reply, setWorkState(db, userId, params.id, body.state)),
  );

  app.put(
    "/works/:id/chapters/read",
    { schema: { params: byId, body: readChaptersInputSchema, response: changed } },
    async ({ params, body }, reply) =>
      done(reply, markChapters(db, userId, params.id, body.chapterIds, body.finished)),
  );

  app.put(
    "/works/:id/review",
    { schema: { params: byId, body: reviewSchema, response: changed } },
    async ({ params, body }, reply) => done(reply, saveReview(db, userId, params.id, body)),
  );

  app.post(
    "/works/:id/readings",
    { schema: { params: byId, response: { 200: byId, ...errors } } },
    async ({ params }, reply) => {
      const id = startAgain(db, userId, params.id);
      return id ? { id } : reply.code(404).send(failure("notFound"));
    },
  );

  app.post(
    "/me/readings/:id/restore",
    { schema: { params: byId, response: changed } },
    async ({ params }, reply) => done(reply, restoreReading(db, userId, params.id)),
  );

  app.get("/me/activity", { schema: { response: { 200: activityOverviewSchema } } }, async () =>
    getActivity(db, userId),
  );

  app.delete(
    "/me/activity",
    { schema: { querystring: activityRangeSchema, response: changed } },
    async ({ query }, reply) => {
      deleteActivity(db, userId, query);
      return reply.code(204).send();
    },
  );

  app.get(
    "/me/activity/sessions",
    { schema: { querystring: activityRangeSchema, response: { 200: z.array(sessionSchema), ...errors } } },
    async ({ query }) => listSessions(db, userId, query),
  );

  app.put(
    "/me/activity/sessions/:id",
    { schema: { params: z.object({ id: z.uuid() }), body: sessionInputSchema, response: changed } },
    async ({ params, body }, reply) => done(reply, saveSession(db, userId, params.id, body)),
  );

  app.get(
    "/works/:id/media",
    { schema: { params: byId, response: { 200: z.array(albumItemSchema) } } },
    async ({ params }) => getAlbum(db, userId, params.id),
  );

  const listId = z.object({ id: z.uuid() });

  app.get("/lists", { schema: { response: { 200: z.array(listSchema) } } }, async () => getLists(db, userId));

  app.put(
    "/lists/:id",
    { schema: { params: listId, body: listInputSchema, response: changed } },
    async ({ params, body }, reply) => done(reply, saveList(db, userId, params.id, body)),
  );

  app.put(
    "/lists/:id/works",
    { schema: { params: listId, body: listWorksInputSchema, response: changed } },
    async ({ params, body }, reply) => done(reply, setListWorks(db, userId, params.id, body.workIds)),
  );

  app.delete("/lists/:id", { schema: { params: listId, response: changed } }, async ({ params }, reply) => {
    deleteList(db, userId, params.id);
    return reply.code(204).send();
  });

  app.get("/me/preferences", { schema: { response: { 200: preferencesSchema } } }, async () =>
    getPreferences(db, userId),
  );

  app.patch(
    "/me/preferences",
    { schema: { body: preferencesSchema, response: { 200: preferencesSchema, ...errors } } },
    async ({ body }) => savePreferences(db, userId, body),
  );

  app.get("/me/data", { schema: { response: { 200: personalDataSchema } } }, async () =>
    exportPersonalData(db, userId),
  );

  app.post(
    "/me/data",
    {
      schema: { body: personalDataSchema, response: { 200: personalDataResultSchema, ...errors } },
      bodyLimit: MAX_PERSONAL_DATA,
    },
    async ({ body }) => importPersonalData(db, userId, body),
  );

  app.get(
    "/search",
    {
      schema: {
        querystring: z.object({ q: z.string().max(200), read: z.stringbool().default(false) }),
        response: { 200: searchResultSchema, ...errors },
      },
    },
    async ({ query }) => searchText(db, userId, query.q, query.read),
  );

  app.get(
    "/chapters/:id",
    { schema: { params: byId, response: { 200: chapterResponseSchema, ...errors } } },
    async ({ params }, reply) =>
      getChapter(db, userId, params.id) ?? reply.code(404).send(failure("notFound")),
  );

  app.put(
    "/chapters/:id/position",
    { schema: { params: byId, body: positionInputSchema, response: { 204: z.undefined(), ...errors } } },
    async ({ params, body }, reply) => {
      const result = savePosition(db, userId, params.id, body);
      if (result === "notFound") return reply.code(404).send(failure("notFound"));
      if (result === "invalid") return reply.code(400).send(failure("request.invalid"));
      return reply.code(204).send();
    },
  );

  app.post("/library/refresh", { schema: { response: { 200: refreshResultSchema } } }, async () => ({
    changed: await linkedWorks.refresh(),
  }));

  app.get("/me/reader-settings", { schema: { response: { 200: readerSettingsByScopeSchema } } }, async () =>
    getReaderSettings(db, userId),
  );

  app.put(
    "/me/reader-settings/:scope",
    {
      schema: {
        params: z.object({ scope: settingsScopeSchema }),
        body: readerSettingsSchema,
        response: { 200: readerSettingsByScopeSchema, ...errors },
      },
    },
    async ({ params, body }) => {
      saveReaderSettings(db, userId, params.scope, body);
      return getReaderSettings(db, userId);
    },
  );

  const annotationId = z.object({ id: z.uuid() });

  app.get(
    "/annotations",
    {
      schema: {
        querystring: z.object({ workId: z.string().optional() }),
        response: { 200: z.array(annotationSchema) },
      },
    },
    async ({ query }) => listAnnotations(db, userId, query.workId),
  );

  app.put(
    "/annotations/:id",
    {
      schema: {
        params: annotationId,
        body: annotationInputSchema,
        response: { 204: z.undefined(), ...errors },
      },
    },
    async ({ params, body }, reply) =>
      saveAnnotation(db, userId, params.id, body)
        ? reply.code(204).send()
        : reply.code(404).send(failure("notFound")),
  );

  app.delete(
    "/annotations/:id",
    { schema: { params: annotationId, response: { 204: z.undefined(), ...errors } } },
    async ({ params }, reply) => {
      deleteAnnotation(db, userId, params.id);
      return reply.code(204).send();
    },
  );

  const nothing = (reply: FastifyReply) => reply.code(204).send();
  const created = z.object({ id: z.string() });

  app.get("/creations", { schema: { response: { 200: z.array(creationSchema) } } }, async () =>
    listCreations(db),
  );

  app.post(
    "/works",
    {
      schema: {
        body: newWorkSchema,
        response: { 200: created.extend({ chapterId: z.string() }), ...errors },
      },
    },
    async ({ body }) => createWork(db, body),
  );

  app.get(
    "/works/:id/manuscript",
    { schema: { params: byId, response: { 200: manuscriptSchema, ...errors } } },
    async ({ params }) => getManuscript(db, params.id),
  );

  app.put(
    "/works/:id/data",
    { schema: { params: byId, body: workInputSchema, response: changed } },
    async ({ params, body }, reply) => {
      saveWorkData(db, params.id, body);
      return nothing(reply);
    },
  );

  app.put(
    "/works/:id/cover",
    { schema: { params: byId, body: z.object({ assetId: z.string().nullable() }), response: changed } },
    async ({ params, body }, reply) => {
      saveCover(db, params.id, body.assetId);
      return nothing(reply);
    },
  );

  app.post(
    "/works/:id/copy",
    {
      schema: {
        params: byId,
        body: workInputSchema.pick({ title: true }),
        response: { 200: created, ...errors },
      },
    },
    async ({ params, body }) => copyWork(db, userId, params.id, body.title),
  );

  app.delete("/works/:id", { schema: { params: byId, response: changed } }, async ({ params }, reply) => {
    removeWork(db, params.id);
    return nothing(reply);
  });

  app.post(
    "/works/:id/publish",
    { schema: { params: byId, response: { 200: z.object({ published: z.number().int() }), ...errors } } },
    async ({ params }) => publishWork(db, params.id),
  );

  app.post(
    "/works/:id/chapters",
    {
      schema: {
        params: byId,
        body: z.object({ afterId: z.string().optional() }),
        response: { 200: created, ...errors },
      },
    },
    async ({ params, body }) => addChapter(db, params.id, body.afterId),
  );

  app.put(
    "/works/:id/chapters/order",
    {
      schema: {
        params: byId,
        body: z.object({ chapterIds: z.array(z.string()).max(10_000) }),
        response: changed,
      },
    },
    async ({ params, body }, reply) => {
      reorderChapters(db, params.id, body.chapterIds);
      return nothing(reply);
    },
  );

  app.delete("/chapters/:id", { schema: { params: byId, response: changed } }, async ({ params }, reply) => {
    removeChapter(db, params.id);
    return nothing(reply);
  });

  app.get(
    "/chapters/:id/draft",
    { schema: { params: byId, response: { 200: draftSchema.extend(storedDocument), ...errors } } },
    async ({ params }) => getDraft(db, params.id),
  );

  app.put(
    "/chapters/:id/draft",
    {
      bodyLimit: MAX_DOCUMENT,
      schema: { params: byId, body: draftInputSchema, response: { 200: draftSavedSchema, ...errors } },
    },
    async ({ params, body }) => saveDraft(db, params.id, body),
  );

  app.delete(
    "/chapters/:id/draft",
    { schema: { params: byId, response: changed } },
    async ({ params }, reply) => {
      discardDraft(db, params.id);
      return nothing(reply);
    },
  );

  const version = z.object({ version: z.number().int() });
  app.post(
    "/chapters/:id/publish",
    { schema: { params: byId, body: version, response: { 200: version, ...errors } } },
    async ({ params, body }) => publishChapter(db, params.id, body.version),
  );

  app.get(
    "/chapters/:id/history",
    { schema: { params: byId, response: { 200: z.array(historyEntrySchema), ...errors } } },
    async ({ params }) => getHistory(db, params.id),
  );

  app.get(
    "/chapters/:id/history/:entry",
    {
      schema: {
        params: byId.extend({ entry: z.string() }),
        response: { 200: historyTextSchema.extend(storedDocument), ...errors },
      },
    },
    async ({ params }) => getHistoryText(db, params.id, params.entry),
  );

  app.get("/trash", { schema: { response: { 200: z.array(trashItemSchema) } } }, async () => listTrash(db));

  app.delete("/trash", { schema: { response: { 204: z.undefined() } } }, async (_, reply) => {
    emptyTrash(db);
    return nothing(reply);
  });

  const trashed = byId.extend({ type: trashItemSchema.shape.type });
  app.post(
    "/trash/:type/:id/restore",
    { schema: { params: trashed, response: changed } },
    async ({ params }, reply) => {
      restoreFromTrash(db, params.type, params.id);
      return nothing(reply);
    },
  );

  app.delete(
    "/trash/:type/:id",
    { schema: { params: trashed, response: changed } },
    async ({ params }, reply) => {
      deleteFromTrash(db, params.type, params.id);
      return nothing(reply);
    },
  );

  app.get("/folders", { schema: { response: { 200: z.array(watchedFolderSchema) } } }, async () =>
    linkedWorks.watched(),
  );

  app.get(
    "/folders/browse",
    {
      schema: {
        querystring: z.object({ path: z.string().max(1000).optional() }),
        response: { 200: folderListSchema, ...errors },
      },
    },
    async ({ query }) => browseFolders(query.path),
  );

  app.post(
    "/folders/preview",
    { schema: { body: folderInputSchema, response: { 200: folderPreviewSchema, ...errors } } },
    async ({ body }) => linkedWorks.preview(body.path),
  );

  app.post(
    "/folders/link",
    {
      schema: {
        body: folderInputSchema,
        response: { 200: z.object({ workIds: z.array(z.string()) }), ...errors },
      },
    },
    async ({ body }) => ({ workIds: await linkedWorks.add(body.path) }),
  );

  app.delete("/folders/:id", { schema: { params: byId, response: changed } }, async ({ params }, reply) =>
    done(reply, linkedWorks.stopWatching(params.id)),
  );

  // Files are kept as they arrive: a video does not fit in memory.
  app.addContentTypeParser("application/octet-stream", (_, payload, parsed) => parsed(null, payload));
  app.post(
    "/works/:id/assets",
    { schema: { params: byId, response: { 200: uploadedFileSchema, ...errors } } },
    async ({ params, body, headers }) => {
      ownWork(db, params.id);
      if (Number(headers["content-length"] ?? 0) > maxUpload) throw new Refusal("file.tooLarge");
      if (!body) throw new Refusal("file.unsupported");
      return store.receive(params.id, body as Readable, maxUpload);
    },
  );

  app.get(
    "/works/:id/export",
    { schema: { params: byId, querystring: z.object({ format: z.enum(exportFormats) }) } },
    async ({ params, query }, reply) =>
      reply
        .type(exportTypes[query.format])
        // The page gives it its name.
        .header("content-disposition", "attachment")
        .header("x-content-type-options", "nosniff")
        .send(exportedFile(db, store, params.id, query.format)),
  );

  app.get("/imports", { schema: { response: { 200: z.array(importSummarySchema) } } }, async () =>
    imports.list(userId),
  );
  app.post("/imports", { schema: { response: { 200: z.object({ id: z.string() }) } } }, async () =>
    imports.create(userId),
  );
  app.get(
    "/imports/:id",
    { schema: { params: byId, response: { 200: importDetailSchema, ...errors } } },
    async ({ params }) => imports.detail(userId, params.id),
  );
  app.delete("/imports/:id", { schema: { params: byId, response: changed } }, async ({ params }, reply) => {
    await imports.remove(userId, params.id);
    return reply.code(204).send();
  });
  app.post(
    "/imports/:id/files",
    {
      schema: {
        params: byId,
        querystring: z.object({
          name: z.string().min(1).max(MAX_FILE_NAME),
          cover: z.literal("true").optional(),
        }),
        response: changed,
      },
    },
    async ({ params, query, body, headers }, reply) => {
      if (Number(headers["content-length"] ?? 0) > maxUpload) throw new Refusal("file.tooLarge");
      // An empty file has no body at all.
      const file = (body as Readable | undefined) ?? Readable.from([]);
      await imports.receive(userId, params.id, query.name, file, query.cover === "true");
      return reply.code(204).send();
    },
  );
  app.delete(
    "/imports/:id/files",
    {
      schema: {
        params: byId,
        querystring: z.object({ name: z.string().min(1).max(MAX_FILE_NAME) }),
        response: changed,
      },
    },
    async ({ params, query }, reply) => {
      await imports.takeOut(userId, params.id, query.name);
      return reply.code(204).send();
    },
  );
  app.post(
    "/imports/:id/read",
    { schema: { params: byId, response: changed } },
    async ({ params }, reply) => {
      imports.startReading(userId, params.id);
      return reply.code(204).send();
    },
  );
  app.post(
    "/imports/:id/finish",
    { schema: { params: byId, body: importPlanSchema, response: changed }, bodyLimit: MAX_DOCUMENT },
    async ({ params, body }, reply) => {
      await imports.finish(userId, params.id, body);
      return reply.code(204).send();
    },
  );
  const byUnit = byId.extend({ unit: z.coerce.number().int().min(0) });
  app.post(
    "/imports/:id/units/:unit/split",
    { schema: { params: byUnit, body: splitInputSchema, response: changed } },
    async ({ params, body }, reply) => {
      await imports.divide(userId, params.id, params.unit, body.pattern);
      return reply.code(204).send();
    },
  );
  app.get(
    "/imports/:id/units/:unit/chapters/:chapter",
    {
      schema: {
        params: byUnit.extend({ chapter: z.coerce.number().int().min(0) }),
        response: { 200: readTextSchema, ...errors },
      },
    },
    async ({ params }) => imports.text(userId, params.id, params.unit, params.chapter),
  );
  app.get("/imports/:id/units/:unit/cover", { schema: { params: byUnit } }, async ({ params }, reply) =>
    reply
      .type("image/webp")
      .header("cache-control", "private, max-age=3600")
      .header("x-content-type-options", "nosniff")
      .send(await imports.cover(userId, params.id, params.unit)),
  );

  const sendMedia = (reply: FastifyReply, mime: string, path: string) =>
    reply
      .type(mime)
      .header("cache-control", "private, max-age=31536000, immutable")
      .header("x-content-type-options", "nosniff")
      .sendFile(path, store.root, { contentType: false, cacheControl: false });

  app.get("/assets/:id", { schema: { params: byId } }, async ({ params }, reply) => {
    const asset = store.find(params.id);
    if (!asset) return reply.code(404).send(failure("notFound"));
    return sendMedia(reply, asset.mime, store.location(asset));
  });

  app.get("/assets/:id/still", { schema: { params: byId } }, async ({ params }, reply) => {
    const asset = store.find(params.id);
    const path = asset && (await store.still(asset));
    if (!path) return reply.code(404).send(failure("notFound"));
    return sendMedia(reply, "image/webp", path);
  });

  const width = z.coerce.number().refine((value) => imageWidths.some((known) => known === value));
  app.get(
    "/assets/:id/size/:width",
    { schema: { params: byId.extend({ width }) } },
    async ({ params }, reply) => {
      const asset = store.find(params.id);
      const path = asset && (await store.sized(asset, params.width));
      if (!path) return reply.code(404).send(failure("notFound"));
      return sendMedia(reply, "image/webp", path);
    },
  );

  const index = z.coerce.number().int().min(0);
  app.get(
    "/assets/:id/slice/:index",
    { schema: { params: byId.extend({ index }) } },
    async ({ params }, reply) => {
      const asset = store.find(params.id);
      const path = asset && (await store.slice(asset, params.index));
      if (!path) return reply.code(404).send(failure("notFound"));
      return sendMedia(reply, "image/webp", path);
    },
  );
}
