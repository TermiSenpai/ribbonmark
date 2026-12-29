import { join } from "node:path";
import {
  errorSchema,
  newReadingAppSchema,
  readingAppInputSchema,
  readingAppSchema,
  type WorkSummary,
} from "@app/api-contract";
import { APP_NAME } from "@app/api-contract/app";
import { eq } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import sharp from "sharp";
import { z } from "zod";
import type { Db } from "../db/database.ts";
import { works } from "../db/schema.ts";
import { exportedFile } from "../exporting.ts";
import type { AssetStore } from "../library/asset-store.ts";
import { listWorks } from "../library/queries.ts";
import { Refusal } from "../refusal.ts";
import { ACQUISITION, type Link, NAVIGATION, SEARCH, updatedAt, writeFeed, writeSearch } from "./feed.ts";
import { labelsFor } from "./labels.ts";
import { addReadingApp, listReadingApps, removeReadingApp } from "./reading-apps.ts";

const PAGE = 50;
const byId = z.object({ id: z.string() });
const person = { config: { access: "person" } } as const;
const seen = { config: { access: { sees: "work" } } } as const;

/** The keys of the other programs, for the settings of each person. */
export async function readingAppRoutes(instance: FastifyInstance, { db }: { db: Db }) {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const errors = { 400: errorSchema, 404: errorSchema };
  app.get(
    "/me/reading-apps",
    { ...person, schema: { response: { 200: z.array(readingAppSchema) } } },
    async ({ viewer }) => listReadingApps(db, viewer.id),
  );
  app.post(
    "/me/reading-apps",
    { ...person, schema: { body: readingAppInputSchema, response: { 200: newReadingAppSchema, ...errors } } },
    async ({ viewer, body }) => addReadingApp(db, viewer.id, body.name),
  );
  app.delete(
    "/me/reading-apps/:id",
    { ...person, schema: { params: byId, response: { 204: z.undefined(), ...errors } } },
    async ({ viewer, params }, reply) => {
      removeReadingApp(db, viewer.id, params.id);
      return reply.code(204).send();
    },
  );
}

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase();

/** The library of somebody as a catalog that other programs understand: OPDS 1.2. */
export async function opdsRoutes(instance: FastifyInstance, { db, store }: { db: Db; store: AssetStore }) {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const start: Link[] = [
    { rel: "start", href: "/opds", type: NAVIGATION },
    { rel: "search", href: "/opds/search.xml", type: SEARCH },
  ];
  const labelsOf = ({ headers }: FastifyRequest) => labelsFor(headers["accept-language"]);

  app.get("/", person, async (request, reply) => {
    const labels = labelsOf(request);
    const section = (id: "recent" | "reading" | "all") => ({
      id: `urn:catalog:${id}`,
      title: labels[id],
      href: `/opds/${id}`,
      type: ACQUISITION,
    });
    return reply.type(NAVIGATION).send(
      writeFeed({
        id: "urn:catalog:root",
        title: APP_NAME,
        updated: new Date().toISOString(),
        links: [{ rel: "self", href: "/opds", type: NAVIGATION }, ...start],
        sections: [section("recent"), section("reading"), section("all")],
      }),
    );
  });

  app.get("/search.xml", person, async (request, reply) =>
    reply.type(SEARCH).send(writeSearch(APP_NAME, labelsOf(request).search)),
  );

  const query = z.object({
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    q: z.string().trim().max(200).default(""),
  });
  const lists: Record<string, (all: WorkSummary[], text: string) => WorkSummary[]> = {
    all: (all) => all.sort((a, b) => a.title.localeCompare(b.title)),
    recent: (all) => all.sort((a, b) => updatedAt(b).localeCompare(updatedAt(a))),
    reading: (all) =>
      all
        .filter(({ state }) => state === "reading")
        .sort((a, b) => (b.reading?.readAt ?? "").localeCompare(a.reading?.readAt ?? "")),
    search: (all, text) => {
      const words = plain(text).split(/\s+/);
      return all.filter(({ title, originalTitle, series, authors }) => {
        const own = plain([title, originalTitle, series, ...authors].join(" "));
        return words.every((word) => own.includes(word));
      });
    },
  };
  app.get(
    "/:list",
    { ...person, schema: { params: z.object({ list: z.string() }), querystring: query } },
    async (request, reply) => {
      const { list } = request.params;
      const { page, q } = request.query;
      const choose = Object.hasOwn(lists, list) ? lists[list] : undefined;
      if (!choose) throw new Refusal("notFound");
      const labels = labelsOf(request);
      const found = choose(listWorks(db, request.viewer), q);
      const address = (number: number) =>
        `/opds/${list}?${new URLSearchParams({ ...(q && { q }), page: String(number) })}`;
      const to = (rel: string, number: number): Link => ({ rel, href: address(number), type: ACQUISITION });
      return reply.type(ACQUISITION).send(
        writeFeed({
          id: `urn:catalog:${list}${q && `:${encodeURIComponent(q)}`}`,
          title: list === "search" ? labels.results : labels[list as "all"],
          updated: found.map(updatedAt).sort().at(-1) ?? new Date(0).toISOString(),
          links: [
            to("self", page),
            ...start,
            { rel: "up", href: "/opds", type: NAVIGATION },
            ...(page > 1 ? [to("previous", page - 1)] : []),
            ...(found.length > page * PAGE ? [to("next", page + 1)] : []),
          ],
          works: found.slice((page - 1) * PAGE, page * PAGE),
        }),
      );
    },
  );

  const types = { epub: "application/epub+zip", cbz: "application/vnd.comicbook+zip" } as const;
  for (const format of ["epub", "cbz"] as const) {
    app.get(`/works/:id/${format}`, { ...seen, schema: { params: byId } }, async ({ params }, reply) => {
      const { title } = db.select().from(works).where(eq(works.id, params.id)).get()!;
      return reply
        .type(types[format])
        .header("content-disposition", fileNamed(`${title}.${format}`))
        .header("x-content-type-options", "nosniff")
        .send(exportedFile(db, store, params.id, format));
    });
  }

  // Many of these programs only understand the pictures that everybody does.
  for (const [name, width] of [
    ["cover", 1200],
    ["thumbnail", 300],
  ] as const) {
    app.get(`/works/:id/${name}`, { ...seen, schema: { params: byId } }, async ({ params }, reply) => {
      const { coverAssetId } = db.select().from(works).where(eq(works.id, params.id)).get()!;
      const asset = coverAssetId ? store.find(coverAssetId) : null;
      if (!asset) throw new Refusal("notFound");
      const picture = await sharp(join(store.root, store.location(asset)))
        .rotate()
        .resize({ width, withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 85 })
        .toBuffer()
        .catch(() => Promise.reject(new Refusal("notFound")));
      return reply.type("image/jpeg").header("cache-control", "private, max-age=86400").send(picture);
    });
  }
}

/** With any letters, and with the plain ones for the programs that do not know them. */
function fileNamed(name: string): string {
  const clean = name.replace(/[\\/:*?"<>|]|\p{Cc}/gu, " ").trim();
  const plainName = plain(clean).replace(/[^\x20-\x7e]/g, "_");
  const encoded = encodeURIComponent(clean).replace(
    /['()*]/g,
    (letter) => `%${letter.charCodeAt(0).toString(16)}`,
  );
  return `attachment; filename="${plainName}"; filename*=UTF-8''${encoded}`;
}
