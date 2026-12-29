import {
  errorSchema,
  extensionChangesSchema,
  extensionPreviewSchema,
  extensionSchema,
  extensionSourceSchema,
  MAX_EXTENSION,
  repositorySchema,
} from "@app/api-contract";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Extensions } from "./extensions.ts";

const config = { access: "admin" } as const;
const errors = { 400: errorSchema, 404: errorSchema, 409: errorSchema };
const done = { 204: z.undefined(), ...errors };
const byId = z.object({ id: z.string() });
const nothing = (reply: FastifyReply) => reply.code(204).send();
/** Its code goes inside a JSON, where many letters take two. */
const bodyLimit = 2 * MAX_EXTENSION + 1024;

/** Choosing which extensions there are, and what each one can do. */
export async function extensionAdminRoutes(
  instance: FastifyInstance,
  { extensions }: { extensions: Extensions },
) {
  const app = instance.withTypeProvider<ZodTypeProvider>();

  app.get(
    "/extensions",
    { config, schema: { response: { 200: z.array(extensionSchema) } } },
    async ({ headers }) => extensions.list(headers["accept-language"]),
  );
  app.post(
    "/extensions/preview",
    {
      config,
      bodyLimit,
      schema: { body: extensionSourceSchema, response: { 200: extensionPreviewSchema, ...errors } },
    },
    async ({ body, headers }) => extensions.inspect(body, headers["accept-language"]),
  );
  app.post(
    "/extensions",
    {
      config,
      bodyLimit,
      schema: {
        body: z.object({ source: extensionSourceSchema, sha256: z.string() }),
        response: { 200: byId, ...errors },
      },
    },
    async ({ body }) => extensions.install(body.source, body.sha256),
  );
  app.patch(
    "/extensions/:id",
    { config, schema: { params: byId, body: extensionChangesSchema, response: done } },
    async ({ params, body }, reply) => {
      await extensions.change(params.id, body);
      return nothing(reply);
    },
  );
  app.delete(
    "/extensions/:id",
    { config, schema: { params: byId, response: done } },
    async ({ params }, reply) => {
      await extensions.remove(params.id);
      return nothing(reply);
    },
  );

  app.get(
    "/repositories",
    { config, schema: { response: { 200: z.array(repositorySchema) } } },
    async ({ headers }) => extensions.listRepositories(headers["accept-language"]),
  );
  app.post(
    "/repositories",
    {
      config,
      schema: {
        body: z.object({ url: z.string().trim().min(1).max(2000) }),
        response: { 200: byId, ...errors },
      },
    },
    async ({ body }) => extensions.addRepository(body.url),
  );
  app.post(
    "/repositories/:id/refresh",
    { config, schema: { params: byId, response: done } },
    async ({ params }, reply) => {
      await extensions.refreshRepository(params.id);
      return nothing(reply);
    },
  );
  app.delete(
    "/repositories/:id",
    { config, schema: { params: byId, response: done } },
    async ({ params }, reply) => {
      extensions.removeRepository(params.id);
      return nothing(reply);
    },
  );
}
