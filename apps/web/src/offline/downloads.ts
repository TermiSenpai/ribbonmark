import {
  assetUrl,
  type Chapter,
  type ChapterSize,
  sizedUrl,
  sliceHeight,
  sliceUrl,
  stillUrl,
  type WorkDetail,
} from "@app/api-contract";
import { type ContentDocument, documentMedia, type Media } from "@app/content";
import { personCache } from "@app/offline";

/** What somebody wants to have of a work. */
export type DownloadPlan = {
  /** Null for all of them, also the ones that are published later. */
  chapterIds: string[] | null;
  pictures: "original" | "light";
  /** Videos too. */
  sounds: boolean;
};
type Bytes = { text: number; pictures: number; sounds: number };
type SavedChapter = { revision: number; quality: string; files: string[] };

/** What is written on the device about a download, so that it can go on another day. */
type Entry = {
  workId: string;
  title: string;
  plan: DownloadPlan;
  paused: boolean;
  /** There was no room for more. */
  full: boolean;
  /** Taken away one by one from a whole work. */
  skipped: string[];
  total: number;
  /** The ones that can be read whole. */
  chapters: Record<string, SavedChapter>;
  common: string[];
  /** Every file that there is, and what it takes. */
  files: Record<string, [kind: keyof Bytes, bytes: number]>;
};

export type Download = {
  workId: string;
  title: string;
  plan: DownloadPlan;
  /** Chapters of a whole work that are not wanted. */
  skipped: readonly string[];
  paused: boolean;
  state: "waiting" | "working" | "ready" | "paused" | "full";
  total: number;
  done: number;
  chapterIds: ReadonlySet<string>;
  bytes: Bytes;
};

type Options = {
  caches: CacheStorage | undefined;
  /** Straight from the network: what is already kept is of no use here. */
  fetcher: typeof fetch;
  person: () => string | null;
  locks?: LockManager | undefined;
};

const RECORDS = "/offline/works/";
const LIGHT_WIDTH = 1280;
const AT_ONCE = 3;
/** With hundreds of chapters, writing all that is known after each one would take longer than bringing them. */
const SAVE_EVERY_MS = 1000;

const encode = encodeURIComponent;
const chapterPath = (id: string) => `/api/chapters/${encode(id)}`;
const workPath = (id: string) => `/api/works/${encode(id)}`;
const qualityOf = ({ pictures, sounds }: DownloadPlan) => `${pictures}${sounds ? "+sounds" : ""}`;

/** The work, or what it needs, is not there for whoever asks. */
class Gone extends Error {}

/** Addresses of the media of a chapter, as the reader asks for them. */
export function urlsOf(
  document: ContentDocument,
  { pictures, sounds }: DownloadPlan,
  profile: WorkDetail["readingProfile"],
): string[] {
  const picture = (id: string) => (pictures === "light" ? sizedUrl(id, LIGHT_WIDTH) : assetUrl(id));
  const urls = documentMedia(document).flatMap((media: Media): string[] => {
    const { src } = media;
    if (media.kind === "audio") return sounds ? [assetUrl(src)] : [];
    if (media.kind === "video")
      return [
        ...(media.poster ? [picture(media.poster)] : []),
        ...(media.captions ? [assetUrl(media.captions)] : []),
        ...(sounds ? [assetUrl(src)] : []),
      ];
    // Smaller, it would not move.
    if (media.animated) return [assetUrl(src), stillUrl(src)];
    if (profile !== "strip" || !media.height || media.height <= sliceHeight * 2) return [picture(src)];
    const slices = Array.from({ length: Math.ceil(media.height / sliceHeight) }, (_, index) =>
      sliceUrl(src, index),
    );
    return pictures === "light" ? slices : [assetUrl(src), ...slices];
  });
  return [...new Set(urls)];
}

const kindOf = (type: string): keyof Bytes =>
  type.startsWith("image/") ? "pictures" : /^(?:video|audio)\//.test(type) ? "sounds" : "text";

/** Works that can be read on this device without connection. One at a time, in reading order. */
export class Downloads {
  list: readonly Download[] = [];
  private readonly options: Options;
  private readonly entries = new Map<string, Entry>();
  private readonly listeners = new Set<() => void>();
  private working: { workId: string; stop: AbortController } | null = null;
  private turn: Promise<unknown> = Promise.resolve();
  private savedAt = 0;

  constructor(options: Options) {
    this.options = options;
  }

  get isPossible() {
    return this.options.caches !== undefined;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  of = (workId: string) => this.list.find((download) => download.workId === workId);
  has = (chapterId: string) => this.list.some(({ chapterIds }) => chapterIds.has(chapterId));

  /** What was downloaded another day, or in another window. */
  async load() {
    await this.inTurn(async () => {
      const cache = await this.cache();
      const found: Entry[] = [];
      for (const { url } of (await cache?.keys()) ?? []) {
        const { pathname } = new URL(url);
        const entry = pathname.startsWith(RECORDS) ? await this.read(pathname) : null;
        if (entry) found.push(entry);
      }
      this.entries.clear();
      for (const entry of found) this.entries.set(entry.workId, entry);
      this.tell();
    });
  }

  /** More chapters are added to the ones there were. The quality is the last one that was asked for. */
  async add({ id, title }: { id: string; title: string }, plan: DownloadPlan) {
    const before = this.entries.get(id);
    const all = plan.chapterIds === null || before?.plan.chapterIds === null;
    const chapterIds = all
      ? null
      : [...new Set([...(before?.plan.chapterIds ?? []), ...(plan.chapterIds ?? [])])];
    const entry: Entry = {
      workId: id,
      total: chapterIds?.length ?? 0,
      chapters: {},
      common: [],
      files: {},
      ...before,
      skipped: plan.chapterIds
        ? (before?.skipped ?? []).filter((chapterId) => !plan.chapterIds?.includes(chapterId))
        : [],
      title,
      plan: { ...plan, chapterIds },
      paused: false,
      full: false,
    };
    this.entries.set(id, entry);
    await this.save(entry);
    await this.bring(id);
  }

  async pause(workId: string) {
    const entry = this.entries.get(workId);
    if (!entry) return;
    entry.paused = true;
    this.stop(workId);
    await this.save(entry);
  }

  async resume(workId: string) {
    const entry = this.entries.get(workId);
    if (!entry) return;
    Object.assign(entry, { paused: false, full: false });
    await this.save(entry);
    await this.bring(workId);
  }

  async remove(workId: string) {
    const entry = this.entries.get(workId);
    if (!entry) return;
    this.entries.delete(workId);
    this.stop(workId);
    this.tell();
    const cache = await this.cache();
    await cache?.delete(RECORDS + encode(workId));
    await this.inTurn(() => this.clean(entry, new Set()));
  }

  /** The ones that are published later still come, if it was the whole work. */
  async removeChapters(workId: string, ids: readonly string[]) {
    const entry = this.entries.get(workId);
    if (!entry) return;
    const wanted = entry.plan.chapterIds ?? Object.keys(entry.chapters);
    if (wanted.every((id) => ids.includes(id))) return this.remove(workId);
    this.stop(workId);
    if (entry.plan.chapterIds)
      entry.plan = { ...entry.plan, chapterIds: entry.plan.chapterIds.filter((id) => !ids.includes(id)) };
    else entry.skipped = [...new Set([...entry.skipped, ...ids])];
    entry.total -= ids.filter((id) => wanted.includes(id)).length;
    for (const id of ids) delete entry.chapters[id];
    await this.save(entry);
    await this.inTurn(() => this.clean(entry, neededBy(entry)));
    await this.bring(workId);
  }

  /** Brings what is missing and what has changed. */
  async refresh() {
    await Promise.all(
      [...this.entries.values()]
        .filter(({ paused, full }) => !paused && !full)
        .map(({ workId }) => this.bring(workId)),
    );
  }

  /** The browser may delete by itself what is not used, and closing the app may leave files of nobody. */
  async check() {
    const cache = await this.cache();
    if (!cache || this.working) return;
    const there = new Set((await cache.keys()).map(({ url }) => new URL(url).pathname));
    for (const entry of this.entries.values()) {
      const lost = Object.entries(entry.chapters).filter(
        ([id, { files }]) => !there.has(chapterPath(id)) || files.some((file) => !there.has(file)),
      );
      if (lost.length === 0) continue;
      for (const [id] of lost) delete entry.chapters[id];
      entry.files = Object.fromEntries(Object.entries(entry.files).filter(([path]) => there.has(path)));
      await this.save(entry);
    }
    const known = new Set([...this.entries.values()].flatMap(({ files }) => Object.keys(files)));
    for (const path of there)
      if (/^\/api\/(?:assets|chapters)\//.test(path) && !known.has(path)) await cache.delete(path);
  }

  private stop(workId: string) {
    if (this.working?.workId === workId) this.working.stop.abort();
  }

  private bring(workId: string) {
    return this.inTurn(async () => {
      const entry = this.entries.get(workId);
      if (!entry || entry.paused) return;
      const stop = new AbortController();
      this.working = { workId, stop };
      this.tell();
      try {
        await this.bringAll(entry, stop.signal);
      } catch (error) {
        if (error instanceof Gone) this.entries.delete(workId);
        else if (error instanceof DOMException && error.name === "QuotaExceededError") entry.full = true;
        // Anything else is the connection, or that it was stopped: it goes on the next time.
      } finally {
        this.working = null;
      }
      if (this.entries.has(workId)) await this.save(entry);
      else {
        const cache = await this.cache();
        await cache?.delete(RECORDS + encode(workId));
        await this.clean(entry, new Set());
        this.tell();
      }
    });
  }

  private async bringAll(entry: Entry, signal: AbortSignal) {
    const { workId, plan } = entry;
    const quality = qualityOf(plan);
    const path = workPath(workId);
    const work: WorkDetail = await this.keepJson(entry, path, signal);
    const sizes: ChapterSize[] = await (await this.ask(`${path}/sizes`, signal)).json();
    const wanted = sizes.filter(({ id }) =>
      plan.chapterIds ? plan.chapterIds.includes(id) : !entry.skipped.includes(id),
    );
    entry.title = work.title;
    entry.total = wanted.length;
    const ids = new Set(wanted.map(({ id }) => id));
    for (const id of Object.keys(entry.chapters)) if (!ids.has(id)) delete entry.chapters[id];
    entry.common = [path, `${path}/media`];
    await this.keepJson(entry, `${path}/media`, signal);
    if (work.coverAssetId) {
      const cover = sizedUrl(work.coverAssetId, 640);
      if (await this.keepFile(entry, cover, signal)) entry.common.push(cover);
    }
    for (const { id, revision } of wanted) {
      const saved = entry.chapters[id];
      if (saved?.revision === revision && saved.quality === quality) continue;
      // It may have been removed or paused in another window.
      const known = await this.read(RECORDS + encode(workId));
      if (!known) throw new Gone();
      if (known.paused) entry.paused = true;
      if (entry.paused) return;
      const response = await this.ask(chapterPath(id), signal);
      const { document }: Chapter = await response.clone().json();
      const urls = urlsOf(document, plan, document.readingProfile ?? work.readingProfile);
      const files: string[] = [];
      for (let start = 0; start < urls.length; start += AT_ONCE) {
        const some = urls.slice(start, start + AT_ONCE);
        const kept = await Promise.all(some.map((url) => this.keepFile(entry, url, signal)));
        files.push(...some.filter((_, index) => kept[index]));
      }
      await this.put(entry, chapterPath(id), response, signal);
      entry.chapters[id] = { revision, quality, files };
      if (performance.now() - this.savedAt > SAVE_EVERY_MS) await this.save(entry);
      else this.tell();
    }
    await this.clean(entry, neededBy(entry));
  }

  private async ask(path: string, signal: AbortSignal): Promise<Response> {
    const response = await this.options.fetcher(path, { signal });
    signal.throwIfAborted();
    if (response.status === 404 || response.status === 403) throw new Gone();
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return response;
  }

  private async keepJson(entry: Entry, path: string, signal: AbortSignal) {
    const response = await this.ask(path, signal);
    await this.put(entry, path, response.clone(), signal);
    return response.json();
  }

  /** False if the server does not have it either: the chapter is read without it, as with connection. */
  private async keepFile(entry: Entry, path: string, signal: AbortSignal): Promise<boolean> {
    if (entry.files[path]) return true;
    const cache = await this.cache();
    const known = await cache?.match(path);
    if (known) {
      entry.files[path] = [kindOf(known.headers.get("content-type") ?? ""), await sizeOf(known)];
      return true;
    }
    try {
      await this.put(entry, path, await this.ask(path, signal), signal);
      return true;
    } catch (error) {
      if (error instanceof Gone) return false;
      throw error;
    }
  }

  private async put(entry: Entry, path: string, response: Response, signal: AbortSignal) {
    const cache = await this.cache();
    if (!cache) throw new Error("Nobody is here");
    const length = Number(response.headers.get("content-length"));
    const isPacked = response.headers.has("content-encoding");
    const kind = kindOf(response.headers.get("content-type") ?? "");
    const copy = length > 0 && !isPacked ? null : response.clone();
    await cache.put(path, response);
    entry.files[path] = [kind, copy ? await sizeOf(copy) : length];
    signal.throwIfAborted();
  }

  private async clean(entry: Entry, needed: Set<string>) {
    const cache = await this.cache();
    const extra = Object.keys(entry.files).filter((path) => !needed.has(path));
    await Promise.all(extra.map((path) => cache?.delete(path)));
    for (const path of extra) delete entry.files[path];
  }

  private async save(entry: Entry) {
    this.savedAt = performance.now();
    this.tell();
    const cache = await this.cache();
    // Without room for it, what is missing is looked for again the next time.
    await cache?.put(RECORDS + encode(entry.workId), Response.json(entry)).catch(() => {});
  }

  private async read(path: string): Promise<Entry | null> {
    const cache = await this.cache();
    const kept = await cache?.match(path);
    return kept ? ((await kept.json().catch(() => null)) as Entry | null) : null;
  }

  private async cache() {
    const { caches, person } = this.options;
    const id = person();
    return id === null ? undefined : caches?.open(personCache(id));
  }

  /** One after another, also between windows. */
  private inTurn(task: () => Promise<void>): Promise<void> {
    const { locks } = this.options;
    const mine = this.turn.then(() => (locks ? locks.request("downloads", task) : task()));
    this.turn = mine.catch(() => {});
    return mine as Promise<void>;
  }

  private tell() {
    this.list = [...this.entries.values()].map((entry) => this.show(entry));
    for (const listener of this.listeners) listener();
  }

  private show(entry: Entry): Download {
    const { workId, title, plan, skipped, paused, full, total, chapters, files } = entry;
    const chapterIds = new Set(Object.keys(chapters));
    const bytes: Bytes = { text: 0, pictures: 0, sounds: 0 };
    for (const [kind, size] of Object.values(files)) bytes[kind] += size;
    const isReady = total > 0 && chapterIds.size >= total;
    const isWorking = this.working?.workId === workId;
    const pending = full ? "full" : paused ? "paused" : isWorking ? "working" : "waiting";
    const state = isReady && !isWorking ? "ready" : pending;
    return { workId, title, plan, skipped, paused, total, done: chapterIds.size, chapterIds, bytes, state };
  }
}

const sizeOf = async (response: Response) => (await response.blob()).size;

const neededBy = ({ chapters, common }: Entry) =>
  new Set([...common, ...Object.entries(chapters).flatMap(([id, { files }]) => [chapterPath(id), ...files])]);
