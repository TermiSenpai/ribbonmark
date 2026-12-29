import { currentPerson, personCache } from "./device.ts";
import { isMedia, partOf, standInsOf } from "./media.ts";

/** The files with which the app opens, as they were in one build. */
export type Shell = { version: string; files: string[] };

type Options = {
  shell: Shell;
  caches: CacheStorage;
  fetcher: typeof fetch;
  origin: string;
  /** How long the server is waited for when there is another way of answering. */
  patienceMs: number;
};

const SHELL = "shell:";
/** The one in use and the one before, that a page may still have open. */
const VERSIONS = 2;
const PAGE = "/";
/** How long a server that did not answer is taken for absent. */
const AWAY_MS = 10_000;

/** What the service worker does: opens the app without the server, and gives the media that was downloaded. */
export class ShellKeeper {
  private readonly options: Options;
  private awayUntil = 0;

  constructor(options: Options) {
    this.options = options;
  }

  private get name() {
    return SHELL + this.options.shell.version;
  }

  async install() {
    const { shell, caches, fetcher } = this.options;
    const cache = await caches.open(this.name);
    try {
      await Promise.all(
        shell.files.map(async (file) => {
          // The page always has the same address, so the one of another version is of no use.
          const known = file === PAGE ? undefined : await caches.match(file);
          const response = known ?? (await fetcher(file, { cache: "no-cache" }));
          if (!response.ok) throw new Error(`${file}: ${response.status}`);
          await cache.put(file, response);
        }),
      );
    } catch (error) {
      await caches.delete(this.name);
      throw error;
    }
  }

  async activate() {
    const { caches } = this.options;
    const shells = (await caches.keys()).filter((name) => name.startsWith(SHELL) && name !== this.name);
    const old = shells.slice(0, Math.max(0, shells.length - (VERSIONS - 1)));
    await Promise.all(old.map((name) => caches.delete(name)));
  }

  /** Null when it is none of its business. */
  answer(request: Request): Promise<Response> | null {
    const { origin, shell } = this.options;
    const { origin: from, pathname, search } = new URL(request.url);
    if (request.method !== "GET" || from !== origin) return null;
    if (isMedia(pathname)) return this.media(request, pathname);
    if (/^\/(?:api|opds)(?:\/|$)/.test(pathname)) return null;
    if (request.mode === "navigate") return this.page(request);
    if (pathname.startsWith("/assets/") || shell.files.includes(pathname + search)) return this.file(request);
    return null;
  }

  /** The one of the server, which is the newest. The one that is kept, if it takes long. */
  private async page(request: Request): Promise<Response> {
    const kept = await this.kept(PAGE);
    if (!kept) return this.options.fetcher(request);
    if (globalThis.navigator?.onLine === false || Date.now() < this.awayUntil) return kept;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<Response>((resolve) => {
      timer = setTimeout(() => {
        this.awayUntil = Date.now() + AWAY_MS;
        resolve(kept);
      }, this.options.patienceMs);
    });
    const current = this.options
      .fetcher(request)
      .then((response) => (response.status >= 500 ? kept : response))
      .catch(() => kept);
    return Promise.race([current, late]).finally(() => clearTimeout(timer));
  }

  /** The name of each file changes with what it says, so the one that is kept is always right. */
  private async file(request: Request): Promise<Response> {
    const known = await this.kept(request);
    if (known) return known;
    const response = await this.options.fetcher(request);
    if (response.ok) {
      const copy = response.clone();
      // Without room for it, it is asked for again the next time.
      await this.options.caches
        .open(this.name)
        .then((cache) => cache.put(request, copy))
        .catch(() => {});
    }
    return response;
  }

  private async media(request: Request, path: string): Promise<Response> {
    const { fetcher, patienceMs } = this.options;
    const saved = await this.downloads();
    const known = await saved?.match(path);
    const range = request.headers.get("range");
    if (known) return partOf(known, range);
    const other = await this.standIn(saved, path);
    if (!other) return fetcher(request);
    if (Date.now() < this.awayUntil) return partOf(other, range);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(resolve, patienceMs, null);
    });
    const asked = fetcher(request)
      .then((response) => (response.status >= 500 ? null : response))
      .catch(() => null);
    const response = await Promise.race([asked, late]).finally(() => clearTimeout(timer));
    if (response) return response;
    this.awayUntil = Date.now() + AWAY_MS;
    return partOf(other, range);
  }

  private async standIn(saved: Cache | undefined, path: string) {
    if (!saved) return undefined;
    for (const other of standInsOf(path)) {
      const found = await saved.match(other);
      if (found) return found;
    }
    return undefined;
  }

  private async downloads() {
    const { caches } = this.options;
    try {
      const person = await currentPerson(caches);
      return person === null ? undefined : await caches.open(personCache(person));
    } catch {
      return undefined;
    }
  }

  private async kept(request: Request | string) {
    const { caches } = this.options;
    try {
      const current = await caches.open(this.name);
      return (await current.match(request)) ?? (await caches.match(request));
    } catch {
      return undefined;
    }
  }
}
