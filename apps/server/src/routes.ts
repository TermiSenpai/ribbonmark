import type { IncomingHttpHeaders } from "node:http";
import { Readable } from "node:stream";
import {
  activityOverviewSchema,
  activityRangeSchema,
  albumItemSchema,
  annotationInputSchema,
  annotationSchema,
  chapterSchema,
  chapterSizeSchema,
  creationSchema,
  draftInputSchema,
  draftSavedSchema,
  draftSchema,
  type ErrorCode,
  type ExportFormat,
  errorSchema,
  exportFormats,
  folderInputSchema,
  folderLinkSchema,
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
  readerSettingsChangesSchema,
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
import { mustSeeChapter } from "./accounts/access.ts";
import { moveWork } from "./accounts/libraries.ts";
import { deviceKind } from "./accounts/sessions.ts";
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
import { changedAt } from "./changes.ts";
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
import { getAlbum, getChapter, getSizes, getWork, listWorks } from "./library/queries.ts";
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
  /** Tells whether something changed. */
  refreshFolders: () => Promise<boolean>;
  imports: Imports;
  maxUpload: number;
};

/** When it was done, for what was done without connection. */
const dateOf = (headers: IncomingHttpHeaders) => changedAt(headers["x-changed-at"]);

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
  const { db, store, linkedWorks, refreshFolders, imports, maxUpload } = services;
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const errors = { 400: errorSchema, 404: errorSchema };

  app.get(
    "/health",
    { config: { access: "anyone" }, schema: { response: { 200: z.object({ status: z.literal("ok") }) } } },
    async () => ({
      status: "ok" as const,
    }),
  );

  app.get(
    "/works",
    { config: { access: "person" }, schema: { response: { 200: z.array(workSummarySchema) } } },
    async ({ viewer }) => listWorks(db, viewer),
  );

  app.get(
    "/works/:id",
    {
      config: { access: { sees: "work" } },
      schema: { params: byId, response: { 200: workDetailSchema, ...errors } },
    },
    async ({ params, viewer }, reply) =>
      getWork(db, viewer, params.id) ?? reply.code(404).send(failure("notFound")),
  );

  /** Answers a change that has nothing to say, or that there is no such thing. */
  const done = (reply: FastifyReply, isDone: boolean) =>
    isDone ? reply.code(204).send() : reply.code(404).send(failure("notFound"));
  const changed = { 204: z.undefined(), ...errors };

  app.put(
    "/works/:id/state",
    {
      config: { access: { sees: "work" } },
      schema: { params: byId, body: workStateInputSchema, response: changed },
    },
    async ({ params, body, viewer, headers }, reply) =>
      done(reply, setWorkState(db, viewer.id, params.id, body.state, dateOf(headers))),
  );

  app.put(
    "/works/:id/chapters/read",
    {
      config: { access: { sees: "work" } },
      schema: { params: byId, body: readChaptersInputSchema, response: changed },
    },
    async ({ params, body, viewer, headers }, reply) =>
      done(reply, markChapters(db, viewer.id, params.id, body.chapterIds, body.finished, dateOf(headers))),
  );

  app.put(
    "/works/:id/review",
    { config: { access: { sees: "work" } }, schema: { params: byId, body: reviewSchema, response: changed } },
    async ({ params, body, viewer, headers }, reply) =>
      done(reply, saveReview(db, viewer.id, params.id, body, dateOf(headers))),
  );

  app.post(
    "/works/:id/readings",
    { config: { access: { sees: "work" } }, schema: { params: byId, response: { 200: byId, ...errors } } },
    async ({ params, viewer }, reply) => {
      const id = startAgain(db, viewer.id, params.id);
      return id ? { id } : reply.code(404).send(failure("notFound"));
    },
  );

  app.post(
    "/me/readings/:id/restore",
    { config: { access: "person" }, schema: { params: byId, response: changed } },
    async ({ params, viewer }, reply) => done(reply, restoreReading(db, viewer.id, params.id)),
  );

  app.get(
    "/me/activity",
    { config: { access: "person" }, schema: { response: { 200: activityOverviewSchema } } },
    async ({ viewer }) => getActivity(db, viewer),
  );

  app.delete(
    "/me/activity",
    { config: { access: "person" }, schema: { querystring: activityRangeSchema, response: changed } },
    async ({ query, viewer }, reply) => {
      deleteActivity(db, viewer.id, query);
      return reply.code(204).send();
    },
  );

  app.get(
    "/me/activity/sessions",
    {
      config: { access: "person" },
      schema: { querystring: activityRangeSchema, response: { 200: z.array(sessionSchema), ...errors } },
    },
    async ({ query, viewer }) => listSessions(db, viewer, query),
  );

  app.put(
    "/me/activity/sessions/:id",
    {
      config: { access: "person" },
      schema: { params: z.object({ id: z.uuid() }), body: sessionInputSchema, response: changed },
    },
    async ({ params, body, viewer }, reply) => {
      mustSeeChapter(db, viewer, body.chapterId);
      return done(reply, saveSession(db, viewer.id, params.id, body));
    },
  );

  app.get(
    "/works/:id/media",
    {
      config: { access: { sees: "work" } },
      schema: { params: byId, response: { 200: z.array(albumItemSchema) } },
    },
    async ({ params, viewer }) => getAlbum(db, viewer.id, params.id),
  );

  app.get(
    "/works/:id/sizes",
    {
      config: { access: { sees: "work" } },
      schema: { params: byId, response: { 200: z.array(chapterSizeSchema) } },
    },
    async ({ params }) => getSizes(db, params.id),
  );

  const listId = z.object({ id: z.uuid() });

  app.get(
    "/lists",
    { config: { access: "person" }, schema: { response: { 200: z.array(listSchema) } } },
    async ({ viewer }) => getLists(db, viewer),
  );

  app.put(
    "/lists/:id",
    { config: { access: "person" }, schema: { params: listId, body: listInputSchema, response: changed } },
    async ({ params, body, viewer }, reply) => done(reply, saveList(db, viewer.id, params.id, body)),
  );

  app.put(
    "/lists/:id/works",
    {
      config: { access: "person" },
      schema: { params: listId, body: listWorksInputSchema, response: changed },
    },
    async ({ params, body, viewer }, reply) => done(reply, setListWorks(db, viewer, params.id, body.workIds)),
  );

  app.delete(
    "/lists/:id",
    { config: { access: "person" }, schema: { params: listId, response: changed } },
    async ({ params, viewer }, reply) => {
      deleteList(db, viewer.id, params.id);
      return reply.code(204).send();
    },
  );

  app.get(
    "/me/preferences",
    { config: { access: "person" }, schema: { response: { 200: preferencesSchema } } },
    async ({ viewer }) => getPreferences(db, viewer.id),
  );

  app.patch(
    "/me/preferences",
    {
      config: { access: "person" },
      schema: { body: preferencesSchema, response: { 200: preferencesSchema, ...errors } },
    },
    async ({ body, viewer, headers }) => savePreferences(db, viewer.id, body, dateOf(headers)),
  );

  app.get(
    "/me/data",
    { config: { access: "person" }, schema: { response: { 200: personalDataSchema } } },
    async ({ viewer }) => exportPersonalData(db, viewer.id),
  );

  app.post(
    "/me/data",
    {
      config: { access: "person" },
      schema: { body: personalDataSchema, response: { 200: personalDataResultSchema, ...errors } },
      bodyLimit: MAX_PERSONAL_DATA,
    },
    async ({ body, viewer }) => importPersonalData(db, viewer, body),
  );

  app.get(
    "/search",
    {
      config: { access: "person" },
      schema: {
        querystring: z.object({ q: z.string().max(200), read: z.stringbool().default(false) }),
        response: { 200: searchResultSchema, ...errors },
      },
    },
    async ({ query, viewer }) => searchText(db, viewer, query.q, query.read),
  );

  app.get(
    "/chapters/:id",
    {
      config: { access: { sees: "chapter" } },
      schema: { params: byId, response: { 200: chapterResponseSchema, ...errors } },
    },
    async ({ params, viewer }, reply) =>
      getChapter(db, viewer.id, params.id) ?? reply.code(404).send(failure("notFound")),
  );

  app.put(
    "/chapters/:id/position",
    {
      config: { access: { sees: "chapter" } },
      schema: { params: byId, body: positionInputSchema, response: { 204: z.undefined(), ...errors } },
    },
    async ({ params, body, viewer }, reply) => {
      const result = savePosition(db, viewer.id, params.id, body, deviceKind(db, viewer.sessionId));
      if (result === "notFound") return reply.code(404).send(failure("notFound"));
      if (result === "invalid") return reply.code(400).send(failure("request.invalid"));
      return reply.code(204).send();
    },
  );

  app.post(
    "/library/refresh",
    { config: { access: "person" }, schema: { response: { 200: refreshResultSchema } } },
    async () => ({
      changed: await refreshFolders(),
    }),
  );

  app.get(
    "/me/reader-settings",
    { config: { access: "person" }, schema: { response: { 200: readerSettingsByScopeSchema } } },
    async ({ viewer }) => getReaderSettings(db, viewer.id),
  );

  app.patch(
    "/me/reader-settings/:scope",
    {
      config: { access: "person" },
      schema: {
        params: z.object({ scope: settingsScopeSchema }),
        body: readerSettingsChangesSchema,
        response: { 200: readerSettingsByScopeSchema, ...errors },
      },
    },
    async ({ params, body, viewer, headers }) => {
      saveReaderSettings(db, viewer.id, params.scope, body, dateOf(headers));
      return getReaderSettings(db, viewer.id);
    },
  );

  const annotationId = z.object({ id: z.uuid() });

  app.get(
    "/annotations",
    {
      config: { access: "person" },
      schema: {
        querystring: z.object({ workId: z.string().optional() }),
        response: { 200: z.array(annotationSchema) },
      },
    },
    async ({ query, viewer }) => listAnnotations(db, viewer, query.workId),
  );

  app.put(
    "/annotations/:id",
    {
      config: { access: "person" },
      schema: {
        params: annotationId,
        body: annotationInputSchema,
        response: { 204: z.undefined(), ...errors },
      },
    },
    async ({ params, body, viewer }, reply) => {
      mustSeeChapter(db, viewer, body.chapterId);
      return done(reply, saveAnnotation(db, viewer.id, params.id, body));
    },
  );

  app.delete(
    "/annotations/:id",
    {
      config: { access: "person" },
      schema: { params: annotationId, response: { 204: z.undefined(), ...errors } },
    },
    async ({ params, viewer, headers }, reply) => {
      deleteAnnotation(db, viewer.id, params.id, dateOf(headers));
      return reply.code(204).send();
    },
  );

  const nothing = (reply: FastifyReply) => reply.code(204).send();
  const created = z.object({ id: z.string() });

  app.get(
    "/creations",
    { config: { access: "editor" }, schema: { response: { 200: z.array(creationSchema) } } },
    async ({ viewer }) => listCreations(db, viewer),
  );

  app.post(
    "/works",
    {
      config: { access: "editor" },
      schema: {
        body: newWorkSchema,
        response: { 200: created.extend({ chapterId: z.string() }), ...errors },
      },
    },
    async ({ body, viewer }) => createWork(db, viewer, body),
  );

  app.get(
    "/works/:id/manuscript",
    {
      config: { access: { edits: "work" } },
      schema: { params: byId, response: { 200: manuscriptSchema, ...errors } },
    },
    async ({ params }) => getManuscript(db, params.id),
  );

  app.put(
    "/works/:id/data",
    {
      config: { access: { edits: "work" } },
      schema: { params: byId, body: workInputSchema, response: changed },
    },
    async ({ params, body }, reply) => {
      saveWorkData(db, params.id, body);
      return nothing(reply);
    },
  );

  app.put(
    "/works/:id/library",
    {
      config: { access: { edits: "work" } },
      schema: { params: byId, body: z.object({ libraryId: z.string() }), response: changed },
    },
    async ({ params, body, viewer }, reply) => {
      moveWork(db, viewer, params.id, body.libraryId);
      return nothing(reply);
    },
  );

  app.put(
    "/works/:id/cover",
    {
      config: { access: { edits: "work" } },
      schema: { params: byId, body: z.object({ assetId: z.string().nullable() }), response: changed },
    },
    async ({ params, body }, reply) => {
      saveCover(db, params.id, body.assetId);
      return nothing(reply);
    },
  );

  app.post(
    "/works/:id/copy",
    {
      config: { access: { edits: "work" } },
      schema: {
        params: byId,
        body: workInputSchema.pick({ title: true }),
        response: { 200: created, ...errors },
      },
    },
    async ({ params, body, viewer }) => copyWork(db, viewer.id, params.id, body.title),
  );

  app.delete(
    "/works/:id",
    { config: { access: { edits: "work" } }, schema: { params: byId, response: changed } },
    async ({ params }, reply) => {
      removeWork(db, params.id);
      return nothing(reply);
    },
  );

  app.post(
    "/works/:id/publish",
    {
      config: { access: { edits: "work" } },
      schema: { params: byId, response: { 200: z.object({ published: z.number().int() }), ...errors } },
    },
    async ({ params }) => publishWork(db, params.id),
  );

  app.post(
    "/works/:id/chapters",
    {
      config: { access: { edits: "work" } },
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
      config: { access: { edits: "work" } },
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

  app.delete(
    "/chapters/:id",
    { config: { access: { edits: "chapter" } }, schema: { params: byId, response: changed } },
    async ({ params }, reply) => {
      removeChapter(db, params.id);
      return nothing(reply);
    },
  );

  app.get(
    "/chapters/:id/draft",
    {
      config: { access: { edits: "chapter" } },
      schema: { params: byId, response: { 200: draftSchema.extend(storedDocument), ...errors } },
    },
    async ({ params }) => getDraft(db, params.id),
  );

  app.put(
    "/chapters/:id/draft",
    {
      config: { access: { edits: "chapter" } },
      bodyLimit: MAX_DOCUMENT,
      schema: { params: byId, body: draftInputSchema, response: { 200: draftSavedSchema, ...errors } },
    },
    async ({ params, body }) => saveDraft(db, params.id, body),
  );

  app.delete(
    "/chapters/:id/draft",
    { config: { access: { edits: "chapter" } }, schema: { params: byId, response: changed } },
    async ({ params }, reply) => {
      discardDraft(db, params.id);
      return nothing(reply);
    },
  );

  const version = z.object({ version: z.number().int() });
  app.post(
    "/chapters/:id/publish",
    {
      config: { access: { edits: "chapter" } },
      schema: { params: byId, body: version, response: { 200: version, ...errors } },
    },
    async ({ params, body }) => publishChapter(db, params.id, body.version),
  );

  app.get(
    "/chapters/:id/history",
    {
      config: { access: { edits: "chapter" } },
      schema: { params: byId, response: { 200: z.array(historyEntrySchema), ...errors } },
    },
    async ({ params }) => getHistory(db, params.id),
  );

  app.get(
    "/chapters/:id/history/:entry",
    {
      config: { access: { edits: "chapter" } },
      schema: {
        params: byId.extend({ entry: z.string() }),
        response: { 200: historyTextSchema.extend(storedDocument), ...errors },
      },
    },
    async ({ params }) => getHistoryText(db, params.id, params.entry),
  );

  app.get(
    "/trash",
    { config: { access: "editor" }, schema: { response: { 200: z.array(trashItemSchema) } } },
    async ({ viewer }) => listTrash(db, viewer),
  );

  app.delete(
    "/trash",
    { config: { access: "editor" }, schema: { response: { 204: z.undefined() } } },
    async ({ viewer }, reply) => {
      emptyTrash(db, viewer);
      return nothing(reply);
    },
  );

  const trashed = byId.extend({ type: trashItemSchema.shape.type });
  app.post(
    "/trash/:type/:id/restore",
    { config: { access: { edits: "trashed" } }, schema: { params: trashed, response: changed } },
    async ({ params }, reply) => {
      restoreFromTrash(db, params.type, params.id);
      return nothing(reply);
    },
  );

  app.delete(
    "/trash/:type/:id",
    { config: { access: { edits: "trashed" } }, schema: { params: trashed, response: changed } },
    async ({ params }, reply) => {
      deleteFromTrash(db, params.type, params.id);
      return nothing(reply);
    },
  );

  app.get(
    "/folders",
    { config: { access: "admin" }, schema: { response: { 200: z.array(watchedFolderSchema) } } },
    async () => linkedWorks.watched(),
  );

  app.get(
    "/folders/browse",
    {
      config: { access: "admin" },
      schema: {
        querystring: z.object({ path: z.string().max(1000).optional() }),
        response: { 200: folderListSchema, ...errors },
      },
    },
    async ({ query }) => browseFolders(query.path),
  );

  app.post(
    "/folders/preview",
    {
      config: { access: "admin" },
      schema: { body: folderInputSchema, response: { 200: folderPreviewSchema, ...errors } },
    },
    async ({ body }) => linkedWorks.preview(body.path),
  );

  app.post(
    "/folders/link",
    {
      config: { access: "admin" },
      schema: {
        body: folderLinkSchema,
        response: { 200: z.object({ workIds: z.array(z.string()) }), ...errors },
      },
    },
    async ({ body }) => ({ workIds: await linkedWorks.add(body.path, body.libraryId) }),
  );

  app.delete(
    "/folders/:id",
    { config: { access: "admin" }, schema: { params: byId, response: changed } },
    async ({ params }, reply) => done(reply, linkedWorks.stopWatching(params.id)),
  );

  // Files are kept as they arrive: a video does not fit in memory.
  app.addContentTypeParser("application/octet-stream", (_, payload, parsed) => parsed(null, payload));
  app.post(
    "/works/:id/assets",
    {
      config: { access: { edits: "work" } },
      schema: { params: byId, response: { 200: uploadedFileSchema, ...errors } },
    },
    async ({ params, body, headers }) => {
      ownWork(db, params.id);
      if (Number(headers["content-length"] ?? 0) > maxUpload) throw new Refusal("file.tooLarge");
      if (!body) throw new Refusal("file.unsupported");
      return store.receive(params.id, body as Readable, maxUpload);
    },
  );

  app.get(
    "/works/:id/export",
    {
      config: { access: { sees: "work" } },
      schema: { params: byId, querystring: z.object({ format: z.enum(exportFormats) }) },
    },
    async ({ params, query }, reply) =>
      reply
        .type(exportTypes[query.format])
        // The page gives it its name.
        .header("content-disposition", "attachment")
        .header("x-content-type-options", "nosniff")
        .send(exportedFile(db, store, params.id, query.format)),
  );

  app.get(
    "/imports",
    { config: { access: "editor" }, schema: { response: { 200: z.array(importSummarySchema) } } },
    async ({ viewer }) => imports.list(viewer.id),
  );
  app.post(
    "/imports",
    { config: { access: "editor" }, schema: { response: { 200: z.object({ id: z.string() }) } } },
    async ({ viewer }) => imports.create(viewer.id),
  );
  app.get(
    "/imports/:id",
    {
      config: { access: "editor" },
      schema: { params: byId, response: { 200: importDetailSchema, ...errors } },
    },
    async ({ params, viewer }) => imports.detail(viewer, params.id),
  );
  app.delete(
    "/imports/:id",
    { config: { access: "editor" }, schema: { params: byId, response: changed } },
    async ({ params, viewer }, reply) => {
      await imports.remove(viewer.id, params.id);
      return reply.code(204).send();
    },
  );
  app.post(
    "/imports/:id/files",
    {
      config: { access: "editor" },
      schema: {
        params: byId,
        querystring: z.object({
          name: z.string().min(1).max(MAX_FILE_NAME),
          cover: z.literal("true").optional(),
        }),
        response: changed,
      },
    },
    async ({ params, query, body, headers, viewer }, reply) => {
      if (Number(headers["content-length"] ?? 0) > maxUpload) throw new Refusal("file.tooLarge");
      // An empty file has no body at all.
      const file = (body as Readable | undefined) ?? Readable.from([]);
      await imports.receive(viewer.id, params.id, query.name, file, query.cover === "true");
      return reply.code(204).send();
    },
  );
  app.delete(
    "/imports/:id/files",
    {
      config: { access: "editor" },
      schema: {
        params: byId,
        querystring: z.object({ name: z.string().min(1).max(MAX_FILE_NAME) }),
        response: changed,
      },
    },
    async ({ params, query, viewer }, reply) => {
      await imports.takeOut(viewer.id, params.id, query.name);
      return reply.code(204).send();
    },
  );
  app.post(
    "/imports/:id/read",
    { config: { access: "editor" }, schema: { params: byId, response: changed } },
    async ({ params, viewer }, reply) => {
      imports.startReading(viewer.id, params.id);
      return reply.code(204).send();
    },
  );
  app.post(
    "/imports/:id/finish",
    {
      config: { access: "editor" },
      schema: { params: byId, body: importPlanSchema, response: changed },
      bodyLimit: MAX_DOCUMENT,
    },
    async ({ params, body, viewer }, reply) => {
      await imports.finish(viewer, params.id, body);
      return reply.code(204).send();
    },
  );
  const byUnit = byId.extend({ unit: z.coerce.number().int().min(0) });
  app.post(
    "/imports/:id/units/:unit/split",
    { config: { access: "editor" }, schema: { params: byUnit, body: splitInputSchema, response: changed } },
    async ({ params, body, viewer }, reply) => {
      await imports.divide(viewer.id, params.id, params.unit, body.pattern);
      return reply.code(204).send();
    },
  );
  app.get(
    "/imports/:id/units/:unit/chapters/:chapter",
    {
      config: { access: "editor" },
      schema: {
        params: byUnit.extend({ chapter: z.coerce.number().int().min(0) }),
        response: { 200: readTextSchema, ...errors },
      },
    },
    async ({ params, viewer }) => imports.text(viewer.id, params.id, params.unit, params.chapter),
  );
  app.get(
    "/imports/:id/units/:unit/cover",
    { config: { access: "editor" }, schema: { params: byUnit } },
    async ({ params, viewer }, reply) =>
      reply
        .type("image/webp")
        .header("cache-control", "private, max-age=3600")
        .header("x-content-type-options", "nosniff")
        .send(await imports.cover(viewer.id, params.id, params.unit)),
  );

  const sendMedia = (reply: FastifyReply, mime: string, path: string) =>
    reply
      .type(mime)
      .header("cache-control", "private, max-age=31536000, immutable")
      .header("x-content-type-options", "nosniff")
      .sendFile(path, store.root, { contentType: false, cacheControl: false });

  app.get(
    "/assets/:id",
    { config: { access: { sees: "asset" } }, schema: { params: byId } },
    async ({ params }, reply) => {
      const asset = store.find(params.id);
      if (!asset) return reply.code(404).send(failure("notFound"));
      return sendMedia(reply, asset.mime, store.location(asset));
    },
  );

  app.get(
    "/assets/:id/still",
    { config: { access: { sees: "asset" } }, schema: { params: byId } },
    async ({ params }, reply) => {
      const asset = store.find(params.id);
      const path = asset && (await store.still(asset));
      if (!path) return reply.code(404).send(failure("notFound"));
      return sendMedia(reply, "image/webp", path);
    },
  );

  const width = z.coerce.number().refine((value) => imageWidths.some((known) => known === value));
  app.get(
    "/assets/:id/size/:width",
    { config: { access: { sees: "asset" } }, schema: { params: byId.extend({ width }) } },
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
    { config: { access: { sees: "asset" } }, schema: { params: byId.extend({ index }) } },
    async ({ params }, reply) => {
      const asset = store.find(params.id);
      const path = asset && (await store.slice(asset, params.index));
      if (!path) return reply.code(404).send(failure("notFound"));
      return sendMedia(reply, "image/webp", path);
    },
  );
}
