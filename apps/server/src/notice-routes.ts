import { errorSchema, noticeAddressSchema, noticeStatusSchema } from "@app/api-contract";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Notifier } from "./notices.ts";

const access = "person" as const;
const done = { 204: z.undefined(), "4xx": errorSchema };

/** Notices for the device that is asking. */
export async function noticeRoutes(app: FastifyInstance, { notifier }: { notifier: Notifier }) {
  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.get(
    "/me/notices",
    { config: { access }, schema: { response: { 200: noticeStatusSchema } } },
    async ({ viewer }) => notifier.status(viewer),
  );

  routes.put(
    "/me/notices",
    { config: { access }, schema: { body: noticeAddressSchema, response: done } },
    async ({ body, viewer }, reply) => {
      notifier.receive(viewer, body);
      return reply.code(204).send();
    },
  );

  routes.delete(
    "/me/notices",
    { config: { access }, schema: { response: done } },
    async ({ viewer }, reply) => {
      notifier.forget(viewer.sessionId);
      return reply.code(204).send();
    },
  );
}
