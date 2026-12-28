import {
  annotationInputSchema,
  annotationSchema,
  chapterSchema,
  type ErrorCode,
  errorSchema,
  positionInputSchema,
  readerSettingsByScopeSchema,
  readerSettingsSchema,
  refreshResultSchema,
  settingsScopeSchema,
  workDetailSchema,
  workSummarySchema,
} from "@app/api-contract";
import type { ContentDocument } from "@app/content";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { deleteAnnotation, listAnnotations, saveAnnotation } from "./annotations.ts";
import type { Db } from "./db/database.ts";
import type { AssetStore } from "./library/asset-store.ts";
import type { LinkedWorks } from "./library/linked-works.ts";
import { getChapter, getWork, listWorks } from "./library/queries.ts";
import { getReaderSettings, savePosition, saveReaderSettings } from "./reading.ts";

export type Services = { db: Db; store: AssetStore; linkedWorks: LinkedWorks; userId: string };

/** The document was checked when it was stored; checking 3,000 blocks again on every reading adds nothing. */
const chapterResponseSchema = chapterSchema.extend({ document: z.custom<ContentDocument>() });
const byId = z.object({ id: z.string() });
const failure = (error: ErrorCode) => ({ error });

export async function apiRoutes(instance: FastifyInstance, { db, store, linkedWorks, userId }: Services) {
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
}
