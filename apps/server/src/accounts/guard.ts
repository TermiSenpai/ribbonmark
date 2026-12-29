import { APP_NAME } from "@app/api-contract/app";
import cookie from "@fastify/cookie";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Db } from "../db/database.ts";
import { findReader } from "../opds/reading-apps.ts";
import { Refusal } from "../refusal.ts";
import { type Access, check, type Viewer } from "./access.ts";
import type { Attempts } from "./attempts.ts";
import { nameKeyOf } from "./people.ts";
import { findSession, KEPT_SECONDS } from "./sessions.ts";

declare module "fastify" {
  interface FastifyContextConfig {
    access?: Access;
  }
  interface FastifyRequest {
    /** Whoever is asking, if they came in. */
    visitor: Viewer | null;
    /** The same, for the routes that need an account. */
    viewer: Viewer;
  }
}

export type GuardOptions = {
  db: Db;
  /** Tells who is asking, by what came with the request. */
  identify: (request: FastifyRequest, reply: FastifyReply) => Viewer | null;
};

/**
 * Decides who can use every route of the server, before reading what was sent. A route that does not say it
 * does not start.
 */
export function guardRoutes(app: FastifyInstance, { db, identify }: GuardOptions) {
  app.decorateRequest("visitor", null);
  app.decorateRequest("viewer", {
    getter(this: FastifyRequest) {
      if (!this.visitor) throw new Refusal("account.required");
      return this.visitor;
    },
  });

  app.addHook("onRoute", ({ url, config }) => {
    if (config?.access === undefined) throw new Error(`The route ${url} does not say who can use it`);
  });

  app.addHook("onRequest", async (request, reply) => {
    request.visitor = identify(request, reply);
    // Never undefined: it would not have started.
    check(db, request.routeOptions.config.access!, request.visitor, request.params as Record<string, string>);
  });
}

/** By the session that the browser keeps. */
export const bySession =
  (db: Db, cookieName: string): GuardOptions["identify"] =>
  (request, reply) => {
    const token = request.cookies[cookieName];
    const found = token ? findSession(db, token) : null;
    if (token && found?.renew) keepCookie(reply, cookieName, token, true);
    return found?.viewer ?? null;
  };

/** By the name and the key that another program sends every time. */
export const byKey =
  (db: Db, attempts: Attempts): GuardOptions["identify"] =>
  (request, reply) => {
    reply.header("www-authenticate", `Basic realm="${APP_NAME}", charset="UTF-8"`);
    const [, sent] = /^Basic ([\w+/=-]+)$/i.exec(request.headers.authorization ?? "") ?? [];
    if (!sent) return null;
    const [name = "", ...rest] = Buffer.from(sent, "base64").toString("utf8").split(":");
    const attempt = attempts.start(request.ip, nameKeyOf(name));
    const viewer = findReader(db, name, rest.join(":"));
    if (viewer) attempt.succeed();
    return viewer;
  };

export const registerCookies = (app: FastifyInstance) => app.register(cookie);

const cookieOptions = { path: "/api", httpOnly: true, sameSite: "lax", secure: "auto" } as const;

/** Without `keep`, until the browser is closed. */
export const keepCookie = (reply: FastifyReply, name: string, token: string, keep: boolean) =>
  reply.setCookie(name, token, { ...cookieOptions, ...(keep && { maxAge: KEPT_SECONDS }) });

export const forgetCookie = (reply: FastifyReply, name: string) => reply.clearCookie(name, cookieOptions);
