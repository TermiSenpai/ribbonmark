import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type {
  ErrorCode,
  Extension,
  ExtensionChanges,
  ExtensionPreview,
  ExtensionRepository,
  ExtensionSource,
} from "@app/api-contract";
import {
  type Asked,
  compareVersions,
  type Description,
  ExtensionFailure,
  type FunctionName,
  type Given,
  type Manifest,
  type Repository,
  repositorySchema,
  type Setting,
  type SettingValues,
  speaking,
} from "@app/extension-sdk";
import type { HostRequest } from "@app/extension-sdk/sandbox";
import { asc, eq, sql } from "drizzle-orm";
import type { Db } from "../db/database.ts";
import { extensionRepositories, extensions, followedWorks } from "../db/schema.ts";
import type { EventLog } from "../events.ts";
import { createId } from "../ids.ts";
import { Refusal } from "../refusal.ts";
import type { Allowed, Download, ExtensionNetwork } from "./network.ts";
import type { ExtensionRunner } from "./runner.ts";

type Options = {
  db: Db;
  events: EventLog;
  runner: ExtensionRunner;
  network: ExtensionNetwork;
  /** Folder of the ones that come with the app. */
  official?: string | undefined;
};
export type ExtensionRow = typeof extensions.$inferSelect;
type RepositoryRow = typeof extensionRepositories.$inferSelect;
type Access = Pick<HostRequest, "headers" | "auth">;

const ACCESS_MS = 5 * 60_000;
const sha256Of = (code: string) => createHash("sha256").update(code).digest("hex");

/** The extensions that there are, and the only way to use them. */
export class Extensions {
  private readonly options: Options;
  /** What goes with the files of each place, that is asked for once for many. */
  private readonly access = new Map<string, { until: number; found: Promise<Access> }>();

  constructor(options: Options) {
    this.options = options;
  }

  /** The ones that come with the app are always there, in its version. Off, until somebody wants them. */
  async prepare() {
    const { official, db } = this.options;
    if (!official) return;
    for (const name of (await readdir(official)).filter((file) => file.endsWith(".js"))) {
      const code = (await readFile(join(official, name), "utf8")).replaceAll("\r\n", "\n");
      const sha256 = sha256Of(code);
      const known = db.select({ sha256: extensions.sha256 }).from(extensions).all();
      if (known.some((row) => row.sha256 === sha256)) continue;
      this.save(code, await this.options.runner.describe(code), "official", null);
    }
  }

  /** In the languages that whoever asks accepts, as every other list. */
  list(languages?: string): Extension[] {
    const { db } = this.options;
    const followed = new Map(
      db
        .select({ id: followedWorks.extensionId, amount: sql<number>`count(*)` })
        .from(followedWorks)
        .groupBy(followedWorks.extensionId)
        .all()
        .map(({ id, amount }) => [id, amount]),
    );
    const repositories = new Map(
      db
        .select()
        .from(extensionRepositories)
        .all()
        .map((row) => [row.id, row]),
    );
    return this.rows().map((row) => {
      const manifest = speaking(row.description.manifest, languages);
      const repository = repositories.get(row.repositoryId ?? "");
      const latest = repository?.list.extensions.find(({ id }) => id === row.id)?.version;
      return {
        ...aboutOf(manifest),
        origin: row.origin,
        repository: repository?.list.name ?? null,
        enabled: row.enabled,
        isComplete: isComplete(row),
        settings: manifest.settings.map((setting) => describeSetting(setting, row.settings)),
        canFollow: canFollow(row),
        followed: followed.get(row.id) ?? 0,
        checkEvery: row.checkEvery,
        update: latest && compareVersions(latest, manifest.version) > 0 ? latest : null,
      };
    });
  }

  /** Reads one without installing it, to see what it asks for. */
  async inspect(source: ExtensionSource, languages?: string): Promise<ExtensionPreview> {
    const { code, description } = await this.read(source);
    const { manifest } = description;
    const current = this.row(manifest.id)?.description.manifest;
    return {
      ...aboutOf(speaking(manifest, languages)),
      sha256: sha256Of(code),
      replaces: current?.version ?? null,
      newHosts: manifest.hosts.filter((host) => !current?.hosts.includes(host)),
      asksForAddress: manifest.settings.some(({ type }) => type === "address"),
    };
  }

  /** Only what was seen: the file of a repository can change in between. */
  async install(source: ExtensionSource, sha256: string): Promise<{ id: string }> {
    const { code, description } = await this.read(source);
    if (sha256Of(code) !== sha256) throw new Refusal("extension.changed");
    const { id, version } = description.manifest;
    const isNew = !this.row(id);
    await this.stop(id);
    this.save(code, description, source.type, source.type === "repository" ? source.repositoryId : null);
    this.options.events.add(isNew ? "extension.installed" : "extension.updated", {
      detail: `${id} ${version}`,
    });
    return { id };
  }

  async change(id: string, { enabled, checkEvery, settings = {} }: ExtensionChanges) {
    const row = this.find(id);
    const values: SettingValues = { ...row.settings };
    for (const [key, value] of Object.entries(settings)) {
      const setting = row.description.manifest.settings.find((one) => one.key === key);
      if (!setting) throw new Refusal("request.invalid");
      if (value === null || value === "") delete values[key];
      else values[key] = valueFor(setting, value);
    }
    this.options.db
      .update(extensions)
      .set({
        settings: values,
        ...(enabled !== undefined && { enabled }),
        ...(checkEvery !== undefined && { checkEvery }),
      })
      .where(eq(extensions.id, id))
      .run();
    // What it was doing was with what it had before.
    await this.stop(id);
  }

  async remove(id: string) {
    if (this.find(id).origin === "official") throw new Refusal("request.invalid");
    this.options.db.delete(extensions).where(eq(extensions.id, id)).run();
    await this.stop(id);
    this.options.events.add("extension.removed", { detail: id });
  }

  listRepositories(languages?: string): ExtensionRepository[] {
    const installed = new Map(this.rows().map((row) => [row.id, row.description.manifest.version]));
    return this.repositoryRows().map(({ id, url, list, checkedAt, error }) => ({
      id,
      url,
      name: list.name,
      extensions: list.extensions.map((extension) => ({
        ...aboutOf(speaking(extension, languages)),
        installed: installed.get(extension.id) ?? null,
      })),
      checkedAt: checkedAt.toISOString(),
      error,
    }));
  }

  async addRepository(address: string): Promise<{ id: string }> {
    const url = addressOf(address);
    const known = this.repositoryRows().find((row) => row.url === url);
    if (known) {
      await this.refreshRepository(known.id);
      return { id: known.id };
    }
    const list = await this.fetchRepository(url).catch(refuse);
    const id = createId();
    this.options.db.insert(extensionRepositories).values({ id, url, list, checkedAt: new Date() }).run();
    return { id };
  }

  /** Looks for what is new in it. When it cannot, what it had is still there. */
  async refreshRepository(id: string) {
    const row = this.repositoryRows().find((one) => one.id === id);
    if (!row) throw new Refusal("notFound");
    let found: Partial<RepositoryRow>;
    try {
      found = { list: await this.fetchRepository(row.url), error: null };
    } catch (error) {
      found = { error: codeOf(error) };
    }
    this.options.db
      .update(extensionRepositories)
      .set({ ...found, checkedAt: new Date() })
      .where(eq(extensionRepositories.id, id))
      .run();
  }

  async refreshRepositories() {
    for (const { id } of this.repositoryRows()) await this.refreshRepository(id);
  }

  removeRepository(id: string) {
    const { changes } = this.options.db
      .delete(extensionRepositories)
      .where(eq(extensionRepositories.id, id))
      .run();
    if (changes === 0) throw new Refusal("notFound");
  }

  /** The ones that can be used now. */
  ready(): ExtensionRow[] {
    return this.rows().filter((row) => row.enabled && isComplete(row));
  }

  /** One that can be used now. For whoever is not in charge of them, the others do not exist. */
  get(id: string): ExtensionRow {
    const row = this.row(id);
    if (!row?.enabled || !isComplete(row)) throw new Refusal("notFound");
    return row;
  }

  async call<Name extends FunctionName>(id: string, name: Name, asked: Asked[Name]): Promise<Given[Name]> {
    const row = this.get(id);
    const { runner, network } = this.options;
    const allowed = allowedFor(row);
    return runner
      .call(row, name, asked, {
        settings: settingsFor(row),
        fetch: (request, signal) => network.request(request, allowed, signal),
      })
      .catch((error) => this.fail(id, error));
  }

  /** A file or a picture of a work, to the disk. */
  async download(id: string, file: Download, signal?: AbortSignal) {
    const row = this.get(id);
    try {
      const access = await this.accessTo(row, file.url);
      return await this.options.network.download({ ...file, ...access }, allowedFor(row), signal);
    } catch (error) {
      if (signal?.aborted) throw error;
      return this.fail(id, error);
    }
  }

  private async accessTo(row: ExtensionRow, url: string): Promise<Access> {
    if (!row.description.functions.includes("getAccess")) return { headers: {} };
    const key = `${row.id} ${URL.parse(url)?.origin}`;
    const known = this.access.get(key);
    if (known && known.until > Date.now()) return known.found;
    const found = this.call(row.id, "getAccess", { url }).then(({ headers, auth }) => ({
      headers: lowerCase(headers),
      ...(auth && { auth }),
    }));
    this.access.set(key, { until: Date.now() + ACCESS_MS, found });
    found.catch(() => this.access.delete(key));
    return found;
  }

  private fail(id: string, error: unknown): never {
    if (error instanceof ExtensionFailure) {
      const { code, detail } = error;
      // Only what this program says: what the extension says could tell what somebody reads.
      const isOurs = code === "extension.notAllowed" || /^HTTP \d+$/.test(detail ?? "");
      this.options.events.add("extension.failed", {
        detail: [id, code, ...(isOurs ? [detail] : [])].join(" "),
      });
    }
    return refuse(error);
  }

  private async read(source: ExtensionSource): Promise<{ code: string; description: Description }> {
    const { runner } = this.options;
    try {
      if (source.type === "file") {
        const code = source.code.replaceAll("\r\n", "\n");
        const description = await runner.describe(code);
        if (this.row(description.manifest.id)?.origin === "official") throw new Refusal("request.invalid");
        return { code, description };
      }
      const repository = this.repositoryRows().find(({ id }) => id === source.repositoryId);
      const listed = repository?.list.extensions.find(({ id }) => id === source.extensionId);
      if (!repository || !listed) throw new Refusal("notFound");
      const { body: code } = await this.fetchFrom(repository.url, new URL(listed.url, repository.url).href);
      if (sha256Of(code) !== listed.sha256) throw new Refusal("extension.changed");
      const description = await runner.describe(code);
      const { id, version } = description.manifest;
      if (id !== listed.id || version !== listed.version) throw new Refusal("extension.changed");
      if (this.row(id)?.origin === "official") throw new Refusal("request.invalid");
      return { code, description };
    } catch (error) {
      return refuse(error);
    }
  }

  private async fetchRepository(url: string): Promise<Repository> {
    const { body } = await this.fetchFrom(url, url);
    let found: unknown;
    try {
      found = JSON.parse(body);
    } catch {
      throw new ExtensionFailure("extension.invalid", "JSON");
    }
    const { data } = repositorySchema.safeParse(found);
    if (!data) throw new ExtensionFailure("extension.invalid", "repository");
    return data;
  }

  /** The files can be in another place of the internet, but never in another one of the house. */
  private async fetchFrom(repository: string, url: string) {
    const host = URL.parse(url)?.hostname;
    const allowed = { addresses: [repository], hosts: host ? [host] : [] };
    const answer = await this.options.network.request({ url, method: "GET", headers: {} }, allowed);
    if (answer.status !== 200) throw new ExtensionFailure("extension.unreachable", `HTTP ${answer.status}`);
    return answer;
  }

  private save(
    code: string,
    description: Description,
    origin: ExtensionRow["origin"],
    repositoryId: string | null,
  ) {
    const { id } = description.manifest;
    const values = { code, sha256: sha256Of(code), description, origin, repositoryId };
    this.options.db
      .insert(extensions)
      .values({ id, ...values, enabled: false, settings: {}, installedAt: new Date() })
      .onConflictDoUpdate({ target: extensions.id, set: values })
      .run();
  }

  private async stop(id: string) {
    for (const key of this.access.keys()) if (key.startsWith(`${id} `)) this.access.delete(key);
    await this.options.runner.stop(id);
  }

  private find(id: string): ExtensionRow {
    const row = this.row(id);
    if (!row) throw new Refusal("notFound");
    return row;
  }

  private row = (id: string) => this.options.db.select().from(extensions).where(eq(extensions.id, id)).get();

  private rows = (): ExtensionRow[] =>
    this.options.db.select().from(extensions).orderBy(asc(extensions.installedAt), asc(extensions.id)).all();

  private repositoryRows = (): RepositoryRow[] =>
    this.options.db.select().from(extensionRepositories).orderBy(asc(extensionRepositories.id)).all();
}

const aboutOf = ({
  id,
  name,
  version,
  description,
  hosts,
}: Pick<Manifest, "id" | "name" | "version" | "description" | "hosts">) => ({
  id,
  name,
  version,
  description,
  hosts,
});

export const canFollow = ({ description }: Pick<ExtensionRow, "description">) =>
  description.functions.includes("listChapters");

const isRequired = (setting: Setting) => setting.type === "address" && setting.required === true;

const isComplete = ({ description, settings }: Pick<ExtensionRow, "description" | "settings">) =>
  description.manifest.settings.every((setting) => !isRequired(setting) || Boolean(settings[setting.key]));

function describeSetting(setting: Setting, values: SettingValues): Extension["settings"][number] {
  const { key, label, help, type } = setting;
  const value = values[key] ?? null;
  return {
    key,
    label,
    ...(help !== undefined && { help }),
    type,
    required: isRequired(setting),
    options: setting.type === "choice" ? setting.options : [],
    value: type === "password" ? null : value,
    isSet: value !== null,
  };
}

function valueFor(setting: Setting, value: string | boolean): string | boolean {
  if ((setting.type === "switch") !== (typeof value === "boolean")) throw new Refusal("request.invalid");
  if (typeof value === "boolean") return value;
  if (setting.type === "address") return addressOf(value);
  if (setting.type === "choice" && !setting.options.some((option) => option.value === value)) {
    throw new Refusal("request.invalid");
  }
  return setting.type === "password" ? value : value.trim();
}

/** What the extension gets: a value for each one, also for the ones that nobody has written. */
const settingsFor = ({ description, settings }: ExtensionRow): SettingValues =>
  Object.fromEntries(
    description.manifest.settings.map((setting) => [
      setting.key,
      settings[setting.key] ??
        (setting.type === "switch" ? false : setting.type === "choice" ? setting.options[0]!.value : ""),
    ]),
  );

const allowedFor = ({ description: { manifest }, settings }: ExtensionRow): Allowed => ({
  hosts: manifest.hosts,
  addresses: manifest.settings.flatMap(({ key, type }) =>
    type === "address" && typeof settings[key] === "string" ? settings[key] : [],
  ),
});

function addressOf(text: string): string {
  const typed = text.trim();
  // Many write it as they see it in the browser, which hides the beginning.
  const url = URL.parse(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password) {
    throw new Refusal("request.invalid");
  }
  url.hash = "";
  return url.href;
}

const lowerCase = (headers: Record<string, string>) =>
  Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));

export function codeOf(error: unknown): ErrorCode {
  if (error instanceof ExtensionFailure || error instanceof Refusal) return error.code;
  return "server.unexpected";
}

/** So that whoever asked gets its code. */
function refuse(error: unknown): never {
  if (error instanceof ExtensionFailure) throw new Refusal(error.code);
  throw error;
}
