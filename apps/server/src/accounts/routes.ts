import {
  acceptSchema,
  accountDetailSchema,
  accountSchema,
  errorSchema,
  invitationGreetingSchema,
  librarySchema,
  newAccountSchema,
  passwordChangeSchema,
  passwordProofSchema,
  sessionStateSchema,
  setupSchema,
  signInSchema,
} from "@app/api-contract";
import { eq } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Db } from "../db/database.ts";
import { users } from "../db/schema.ts";
import type { EventLog } from "../events.ts";
import { Refusal } from "../refusal.ts";
import type { Attempts } from "./attempts.ts";
import { forgetCookie, keepCookie } from "./guard.ts";
import { listLibraries } from "./libraries.ts";
import { isFromHere } from "./origin.ts";
import {
  acceptInvitation,
  changePassword,
  createFirstAccount,
  deletePerson,
  findInvitation,
  isSetUp,
  nameKeyOf,
  provePassword,
  rename,
  whoIs,
} from "./people.ts";
import { closeSession, closeSessions, deviceOf, listSessions, openSession } from "./sessions.ts";

export type AccountServices = {
  db: Db;
  events: EventLog;
  attempts: Attempts;
  cookieName: string;
  /** Written in the window of the server, for making the first account from another device. */
  setupCode: string;
};

const errors = {
  400: errorSchema,
  401: errorSchema,
  403: errorSchema,
  404: errorSchema,
  409: errorSchema,
  429: errorSchema,
};
const done = { 204: z.undefined(), ...errors };
const plainCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Coming in, going out, and what everybody can do with their own account. */
export async function accountRoutes(instance: FastifyInstance, services: AccountServices) {
  const { db, events, attempts, cookieName, setupCode } = services;
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const nothing = (reply: FastifyReply) => reply.code(204).send();

  const comeIn = (request: FastifyRequest, reply: FastifyReply, userId: string, keep: boolean) => {
    if (request.visitor) closeSession(db, request.visitor.id, request.visitor.sessionId);
    const token = openSession(db, userId, { device: deviceOf(request.headers["user-agent"]), keep });
    keepCookie(reply, cookieName, token, keep);
    const { id, name, role } = db.select().from(users).where(eq(users.id, userId)).get()!;
    return { id, name, role };
  };

  app.get(
    "/session",
    { config: { access: "anyone" }, schema: { response: { 200: sessionStateSchema } } },
    async (request) => {
      if (request.visitor) {
        const { id, name, role } = request.visitor;
        return { state: "signedIn" as const, account: { id, name, role } };
      }
      if (isSetUp(db)) return { state: "signedOut" as const };
      return { state: "setup" as const, needsCode: !isFromHere(request) };
    },
  );

  app.post(
    "/setup",
    {
      config: { access: "anyone" },
      schema: { body: setupSchema, response: { 200: accountSchema, ...errors } },
    },
    async (request, reply) => {
      const { code = "", ...account } = request.body;
      if (isSetUp(db)) throw new Refusal("account.alreadySetUp");
      if (!isFromHere(request)) {
        const attempt = attempts.start(request.ip, "setup code");
        if (plainCode(code) !== plainCode(setupCode)) throw new Refusal("account.wrongCode");
        attempt.succeed();
      }
      const id = await createFirstAccount(db, account);
      events.add("account.created", { detail: account.name });
      return comeIn(request, reply, id, true);
    },
  );

  app.post(
    "/session",
    {
      config: { access: "anyone" },
      schema: { body: signInSchema, response: { 200: accountSchema, ...errors } },
    },
    async (request, reply) => {
      const { name, password, keep } = request.body;
      const attempt = tryFrom(request, name);
      const user = await whoIs(db, name, password);
      if (!user) {
        events.add("account.refused", { detail: request.ip });
        throw new Refusal("account.wrong");
      }
      attempt.succeed();
      events.add("account.signedIn", { detail: user.name });
      return comeIn(request, reply, user.id, keep);
    },
  );

  const tryFrom = ({ ip }: FastifyRequest, name: string) => {
    try {
      return attempts.start(ip, nameKeyOf(name));
    } catch (error) {
      events.add("account.blocked", { detail: ip });
      throw error;
    }
  };

  app.delete(
    "/session",
    { config: { access: "anyone" }, schema: { response: done } },
    async ({ visitor }, reply) => {
      if (visitor) closeSession(db, visitor.id, visitor.sessionId);
      forgetCookie(reply, cookieName);
      return nothing(reply);
    },
  );

  const byToken = z.object({ token: z.string().max(100) });
  app.get(
    "/invitations/:token",
    {
      config: { access: "anyone" },
      schema: { params: byToken, response: { 200: invitationGreetingSchema, ...errors } },
    },
    async ({ params }) => ({ person: findInvitation(db, params.token).person }),
  );

  app.post(
    "/invitations/:token",
    {
      config: { access: "anyone" },
      schema: { params: byToken, body: acceptSchema, response: { 200: accountSchema, ...errors } },
    },
    async (request, reply) => {
      const { userId, isNew } = await acceptInvitation(db, request.params.token, request.body);
      const account = comeIn(request, reply, userId, true);
      events.add(isNew ? "account.created" : "account.passwordReset", { detail: account.name });
      return account;
    },
  );

  app.get(
    "/libraries",
    { config: { access: "person" }, schema: { response: { 200: z.array(librarySchema) } } },
    async ({ viewer }) => listLibraries(db, viewer),
  );

  app.get(
    "/me/account",
    { config: { access: "person" }, schema: { response: { 200: accountDetailSchema } } },
    async ({ viewer }) => {
      const { id, name, role, passwordChangedAt } = db
        .select()
        .from(users)
        .where(eq(users.id, viewer.id))
        .get()!;
      const changedAt = passwordChangedAt?.toISOString() ?? null;
      return { id, name, role, passwordChangedAt: changedAt, sessions: listSessions(db, viewer) };
    },
  );

  app.patch(
    "/me/account",
    {
      config: { access: "person" },
      schema: { body: newAccountSchema.pick({ name: true }), response: done },
    },
    async ({ viewer, body }, reply) => {
      rename(db, viewer.id, body.name);
      return nothing(reply);
    },
  );

  /** What is wrong here also counts as an attempt: someone may have found the app open. */
  const prove = async (request: FastifyRequest, password: string) => {
    const attempt = tryFrom(request, request.viewer.name);
    await provePassword(db, request.viewer.id, password);
    attempt.succeed();
  };

  app.put(
    "/me/password",
    { config: { access: "person" }, schema: { body: passwordChangeSchema, response: done } },
    async (request, reply) => {
      const { viewer, body } = request;
      await prove(request, body.current);
      await changePassword(db, viewer.id, body.next, viewer.sessionId);
      events.add("account.passwordChanged", { detail: viewer.name });
      return nothing(reply);
    },
  );

  app.delete(
    "/me/account",
    { config: { access: "person" }, schema: { body: passwordProofSchema, response: done } },
    async (request, reply) => {
      const { viewer, body } = request;
      await prove(request, body.password);
      deletePerson(db, viewer.id);
      events.add("account.deleted", { detail: viewer.name });
      forgetCookie(reply, cookieName);
      return nothing(reply);
    },
  );

  app.delete(
    "/me/sessions",
    { config: { access: "person" }, schema: { response: done } },
    async ({ viewer }, reply) => {
      closeSessions(db, viewer.id, viewer.sessionId);
      return nothing(reply);
    },
  );

  app.delete(
    "/me/sessions/:id",
    { config: { access: "person" }, schema: { params: z.object({ id: z.string() }), response: done } },
    async ({ viewer, params }, reply) => {
      if (!closeSession(db, viewer.id, params.id)) throw new Refusal("notFound");
      return nothing(reply);
    },
  );
}
