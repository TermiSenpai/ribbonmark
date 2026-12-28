import type { ImportDetail, ImportPlan, WorkInput } from "@app/api-contract";
import { expect } from "vitest";
import type { startServer } from "./helpers.ts";

export type Server = Awaited<ReturnType<typeof startServer>>;
export type Files = Record<string, string | Buffer>;

export const send = (server: Server, id: string, name: string, data: string | Buffer, query = "") =>
  server.app.inject({
    method: "POST",
    url: `/api/imports/${id}/files?name=${encodeURIComponent(name)}${query}`,
    headers: { "content-type": "application/octet-stream" },
    payload: Buffer.from(data),
  });

export async function begin(server: Server, files: Files): Promise<string> {
  const { id } = (await server.request("POST", "/imports")).body;
  for (const [name, data] of Object.entries(files)) {
    expect((await send(server, id, name, data)).statusCode).toBe(204);
  }
  return id;
}

export async function settled(server: Server, id: string): Promise<ImportDetail> {
  for (let attempt = 0; ; attempt++) {
    const detail: ImportDetail = await server.get(`/imports/${id}`);
    if (attempt > 700) throw new Error(`Still ${detail.state}`);
    if (detail.state !== "reading" && detail.state !== "saving") return detail;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

export async function read(server: Server, files: Files): Promise<ImportDetail> {
  const id = await begin(server, files);
  expect((await server.request("POST", `/imports/${id}/read`)).status).toBe(204);
  return settled(server, id);
}

export const workData = (work: Partial<WorkInput> = {}): WorkInput => ({
  title: "La sal",
  originalTitle: null,
  authors: ["Inés"],
  language: "es",
  kind: "novel",
  readingProfile: "flow",
  readingDirection: "ltr",
  status: "ongoing",
  synopsis: "",
  genres: [],
  tags: [],
  contentWarnings: [],
  series: null,
  seriesNumber: null,
  year: null,
  ageRating: null,
  ...work,
});

type OnePlan = Extract<ImportPlan, { type: "one" }>;
/** Every chapter of the first unit, as they come. */
export const everything = (detail: ImportDetail, changes: Partial<OnePlan> = {}): OnePlan => ({
  type: "one",
  target: { type: "new" },
  work: { ...workData({ title: "Sin título" }), ...detail.units[0]!.work } as WorkInput,
  cover: detail.units[0]!.hasCover ? { unit: 0 } : null,
  firstNumber: 1,
  chapters: detail.units[0]!.chapters.map(({ title }, chapter) => ({ title, parts: [{ unit: 0, chapter }] })),
  ...changes,
});

export async function finish(server: Server, id: string, plan: ImportPlan): Promise<ImportDetail> {
  const { status, body } = await server.request("POST", `/imports/${id}/finish`, plan);
  expect({ status, body }).toEqual({ status: 204, body: undefined });
  const detail = await settled(server, id);
  expect(detail).toMatchObject({ state: "done", error: null });
  return detail;
}
