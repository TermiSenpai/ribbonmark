import {
  bringInputSchema,
  catalogEntriesSchema,
  catalogSchema,
  catalogWorkSchema,
  errorSchema,
  followingSchema,
} from "@app/api-contract";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Catalogs } from "./catalogs.ts";

const config = { access: "editor" } as const;
const errors = { 400: errorSchema, 404: errorSchema, 409: errorSchema };
const byId = z.object({ id: z.string() });
const long = z.string().min(1).max(2000);
const nothing = (reply: FastifyReply) => reply.code(204).send();

/** Finding works in other places, and following the ones that go on. */
export async function catalogRoutes(instance: FastifyInstance, { catalogs }: { catalogs: Catalogs }) {
  const app = instance.withTypeProvider<ZodTypeProvider>();

  app.get(
    "/catalogs",
    { config, schema: { response: { 200: z.array(catalogSchema) } } },
    async ({ headers }) => catalogs.list(headers["accept-language"]),
  );
  app.get(
    "/catalogs/:id/entries",
    {
      config,
      schema: {
        params: byId,
        querystring: z.object({
          path: long.optional(),
          text: z.string().trim().min(1).max(200).optional(),
          next: long.optional(),
        }),
        response: { 200: catalogEntriesSchema, ...errors },
      },
    },
    async ({ params, query, viewer }) => {
      const { path, text, next } = query;
      return catalogs.entries(viewer, params.id, {
        ...(path !== undefined && { path }),
        ...(text !== undefined && { text }),
        ...(next !== undefined && { next }),
      });
    },
  );
  app.get(
    "/catalogs/:id/work",
    {
      config,
      schema: {
        params: byId,
        querystring: z.object({ work: long }),
        response: { 200: catalogWorkSchema, ...errors },
      },
    },
    async ({ params, query, viewer }) => catalogs.work(viewer, params.id, query.work),
  );
  app.get(
    "/catalogs/:id/picture",
    { config, schema: { params: byId, querystring: z.object({ url: z.string().min(1).max(4000) }) } },
    async ({ params, query }, reply) =>
      reply
        .type("image/webp")
        .header("cache-control", "private, max-age=86400")
        .header("x-content-type-options", "nosniff")
        .send(await catalogs.picture(params.id, query.url)),
  );
  app.post(
    "/catalogs/:id/works",
    { config, schema: { params: byId, body: bringInputSchema, response: { 200: byId, ...errors } } },
    async ({ params, body, viewer }) => catalogs.bring(viewer, params.id, body),
  );

  const following = { config: { access: { edits: "work" } } } as const;
  app.get(
    "/works/:id/following",
    { ...following, schema: { params: byId, response: { 200: followingSchema.nullable(), ...errors } } },
    async ({ params, headers }) => catalogs.following(params.id, headers["accept-language"]),
  );
  app.delete(
    "/works/:id/following",
    { ...following, schema: { params: byId, response: { 204: z.undefined(), ...errors } } },
    async ({ params }, reply) => {
      catalogs.unfollow(params.id);
      return nothing(reply);
    },
  );
  /** Looks now. Tells how many chapters are on their way. */
  app.post(
    "/works/:id/following/check",
    {
      ...following,
      schema: { params: byId, response: { 200: z.object({ chapters: z.number().int() }), ...errors } },
    },
    async ({ params }) => ({ chapters: await catalogs.check(params.id) }),
  );
}
