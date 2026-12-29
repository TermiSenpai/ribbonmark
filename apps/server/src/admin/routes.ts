import { stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import {
  adminOverviewSchema,
  backupSchema,
  errorSchema,
  eventSchema,
  invitationSchema,
  libraryDetailSchema,
  libraryInputSchema,
  type Network,
  networkSchema,
  permissionsInputSchema,
  personSchema,
  serverSettingsSchema,
  taskKindSchema,
  taskSchema,
} from "@app/api-contract";
import { isNull, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  createLibrary,
  deleteLibrary,
  describeLibraries,
  renameLibrary,
  setLibraryPeople,
} from "../accounts/libraries.ts";
import {
  cancelInvitation,
  deletePerson,
  invite,
  inviteToReset,
  listInvitations,
  listPeople,
  setPermissions,
} from "../accounts/people.ts";
import { backupFile, listBackups } from "../backup.ts";
import type { Db } from "../db/database.ts";
import { works } from "../db/schema.ts";
import type { EventLog } from "../events.ts";
import type { AssetStore } from "../library/asset-store.ts";
import type { Maintenance } from "../maintenance.ts";
import type { HomeNetwork } from "../network.ts";
import { Refusal } from "../refusal.ts";
import { getSetting, saveSetting } from "../settings.ts";

export type AdminServices = {
  db: Db;
  store: AssetStore;
  events: EventLog;
  maintenance: Maintenance;
  dataDir: string;
  /** Where the copies are. */
  backups: string;
  network: (() => HomeNetwork | undefined) | undefined;
  onRestore: ((name: string) => void) | undefined;
};

const config = { access: "admin" } as const;
const errors = { 400: errorSchema, 404: errorSchema, 409: errorSchema };
const done = { 204: z.undefined(), ...errors };
const byId = z.object({ id: z.string() });
const nothing = (reply: FastifyReply) => reply.code(204).send();

/** What only whoever administers can see and change. */
export async function adminRoutes(instance: FastifyInstance, services: AdminServices) {
  const { db, events, maintenance, backups, onRestore } = services;
  const app = instance.withTypeProvider<ZodTypeProvider>();

  app.get("/people", { config, schema: { response: { 200: z.array(personSchema) } } }, async () =>
    listPeople(db),
  );

  app.put(
    "/people/:id",
    { config, schema: { params: byId, body: permissionsInputSchema, response: done } },
    async ({ params, body }, reply) => {
      setPermissions(db, params.id, body);
      return nothing(reply);
    },
  );

  app.delete(
    "/people/:id",
    { config, schema: { params: byId, response: done } },
    async ({ params }, reply) => {
      const name = listPeople(db).find(({ id }) => id === params.id)?.name;
      deletePerson(db, params.id);
      events.add("account.deleted", name === undefined ? {} : { detail: name });
      return nothing(reply);
    },
  );

  app.post(
    "/people/:id/password",
    { config, schema: { params: byId, response: { 200: invitationSchema, ...errors } } },
    async ({ params }) => inviteToReset(db, params.id),
  );

  app.get("/invitations", { config, schema: { response: { 200: z.array(invitationSchema) } } }, async () =>
    listInvitations(db),
  );

  app.post(
    "/invitations",
    { config, schema: { body: permissionsInputSchema, response: { 200: invitationSchema, ...errors } } },
    async ({ body }) => invite(db, body),
  );

  app.delete(
    "/invitations/:id",
    { config, schema: { params: byId, response: done } },
    async ({ params }, reply) => {
      cancelInvitation(db, params.id);
      return nothing(reply);
    },
  );

  app.get("/libraries", { config, schema: { response: { 200: z.array(libraryDetailSchema) } } }, async () =>
    describeLibraries(db),
  );

  app.post(
    "/libraries",
    { config, schema: { body: libraryInputSchema, response: { 200: byId, ...errors } } },
    async ({ body }) => createLibrary(db, body.name),
  );

  app.patch(
    "/libraries/:id",
    { config, schema: { params: byId, body: libraryInputSchema, response: done } },
    async ({ params, body }, reply) => {
      renameLibrary(db, params.id, body.name);
      return nothing(reply);
    },
  );

  app.put(
    "/libraries/:id/people",
    {
      config,
      schema: { params: byId, body: z.object({ people: z.array(z.string()).max(1000) }), response: done },
    },
    async ({ params, body }, reply) => {
      setLibraryPeople(db, params.id, body.people);
      return nothing(reply);
    },
  );

  app.delete(
    "/libraries/:id",
    { config, schema: { params: byId, response: done } },
    async ({ params }, reply) => {
      deleteLibrary(db, params.id);
      return nothing(reply);
    },
  );

  const startedAt = new Date().toISOString();
  app.get("/overview", { config, schema: { response: { 200: adminOverviewSchema } } }, async () => {
    const [last] = await listBackups(backups);
    const { bavail, bsize } = await statfs(services.dataDir);
    return {
      startedAt,
      works: await db.$count(works, isNull(works.removedAt)),
      people: listPeople(db).length,
      disk: { used: await spaceUsed(services), free: bavail * bsize },
      lastBackupAt: last?.createdAt.toISOString() ?? null,
    };
  });

  app.get("/tasks", { config, schema: { response: { 200: z.array(taskSchema) } } }, async () =>
    maintenance.list(),
  );

  /** Does it now, and waits for it. */
  app.post(
    "/tasks/:kind",
    { config, schema: { params: z.object({ kind: taskKindSchema }), response: done } },
    async ({ params }, reply) => {
      await maintenance.run(params.kind);
      return nothing(reply);
    },
  );

  app.get("/events", { config, schema: { response: { 200: z.array(eventSchema) } } }, async () =>
    events.list(),
  );
  app.get("/events/file", { config }, async (_, reply) =>
    reply
      .type("text/plain; charset=utf-8")
      .header("content-disposition", "attachment")
      .header("x-content-type-options", "nosniff")
      .send(events.asText()),
  );

  app.get("/settings", { config, schema: { response: { 200: serverSettingsSchema } } }, async () =>
    getSetting(db, "server"),
  );
  app.patch(
    "/settings",
    {
      config,
      schema: { body: serverSettingsSchema.partial(), response: { 200: serverSettingsSchema, ...errors } },
    },
    async ({ body }) => {
      const settings = Object.assign({ ...getSetting(db, "server") }, body);
      saveSetting(db, "server", settings);
      return settings;
    },
  );

  const byDay = z.object({ name: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
  app.get("/backups", { config, schema: { response: { 200: z.array(backupSchema) } } }, async () =>
    (await listBackups(backups)).map(({ name, createdAt, size }) => ({
      name,
      createdAt: createdAt.toISOString(),
      size,
    })),
  );
  app.get("/backups/:name/file", { config, schema: { params: byDay } }, async ({ params }, reply) => {
    const file = await backupFile(backups, params.name);
    if (!file) throw new Refusal("notFound");
    return reply
      .type("application/zip")
      .header("content-disposition", "attachment")
      .header("x-content-type-options", "nosniff")
      .send(file);
  });
  app.post(
    "/backups/:name/restore",
    { config, schema: { params: byDay, response: done } },
    async ({ params }, reply) => {
      const isKnown = (await listBackups(backups)).some(({ name }) => name === params.name);
      if (!isKnown || !onRestore) throw new Refusal("notFound");
      reply.raw.once("finish", () => onRestore(params.name));
      return nothing(reply);
    },
  );

  const nowhere: Network = { open: false, fixed: true, addresses: [] };
  const describeNetwork = () => services.network?.()?.describe() ?? nowhere;
  app.get("/network", { config, schema: { response: { 200: networkSchema } } }, async () =>
    describeNetwork(),
  );
  app.put(
    "/network",
    {
      config,
      schema: { body: networkSchema.pick({ open: true }), response: { 200: networkSchema, ...errors } },
    },
    async ({ body }) => {
      const network = services.network?.();
      if (!network) throw new Refusal("request.invalid");
      await network.setOpen(body.open);
      return network.describe();
    },
  );
}

/** What the app takes in the disk, without the copies. The same file in two works is kept once. */
async function spaceUsed({ db, dataDir }: AdminServices): Promise<number> {
  const { size } = db.get<{ size: number }>(sql`
    select ifnull(sum(size), 0) as size from (
      select sha256, max(size) as size from (
        select sha256, size from assets union all select sha256, size from work_sources
      ) group by sha256)`);
  const database = await stat(join(dataDir, "app.db"));
  return size + database.size;
}
