import { personCache } from "@app/offline";
import type { Clock } from "./clock.ts";
import type { Connection } from "./connection.ts";

/** With these the app opens. The rest is only kept if somebody downloads it. */
const ALWAYS = new Set(
  [
    "session",
    "works",
    "lists",
    "libraries",
    "annotations",
    "me/reader-settings",
    "me/preferences",
    "me/activity",
  ].map((path) => `/api/${path}`),
);
/** Asked for by dates: the ones that have been seen are there. */
const DATED = "/api/me/activity/sessions";
/** What a proxy says when there is nothing behind it. */
const NOBODY = [502, 503, 504];

const PATIENCE_MS = 800;
/** Past this, waiting is worse than knowing that it cannot be opened. */
const LIMIT_MS = 45_000;
/** The same, when nothing else has been answered either. */
const AWAY_LIMIT_MS = 5000;

type Options = {
  fetcher: typeof fetch;
  /** Only secure pages have them. */
  caches: CacheStorage | undefined;
  connection: Connection;
  /** Learns the time of the server. */
  clock?: Pick<Clock, "learn">;
  /** Who is using the app. */
  person: () => string | null;
  /** How long the server is waited for when there is something kept to show. */
  patienceMs?: number;
  limitMs?: number;
  awayLimitMs?: number;
};

/** The network, with what the server said the last time for when it cannot be reached. */
export function offlineFetch(options: Options): typeof fetch {
  const { fetcher, connection, limitMs = LIMIT_MS, awayLimitMs = AWAY_LIMIT_MS } = options;
  let patience = options.patienceMs ?? PATIENCE_MS;

  const openCache = async () => {
    const person = options.person();
    if (person === null) return undefined;
    return options.caches?.open(personCache(person)).catch(() => undefined);
  };

  const ask = async (input: RequestInfo | URL, init?: RequestInit) => {
    const askedAt = Date.now();
    try {
      const response = await fetcher(input, init);
      if (NOBODY.includes(response.status)) throw new TypeError("Nobody answers");
      connection.set(true);
      options.clock?.learn(response, askedAt);
      return response;
    } catch (error) {
      if (!init?.signal?.aborted) connection.set(false);
      throw error;
    }
  };

  return async (input, init) => {
    if (init?.method !== undefined && init.method !== "GET") return ask(input, init);
    const path = String(input);
    const cache = await openCache();
    const kept = await cache?.match(path).catch(() => undefined);
    if (kept && !connection.isOnline) return kept;

    const start = performance.now();
    let isLate = false;
    const answer = ask(input, init).then(async (response) => {
      if (isLate) patience = Math.min(limitMs, (performance.now() - start) * 2);
      if (cache && response.ok && (kept || ALWAYS.has(path) || path.startsWith(`${DATED}?`))) {
        // Without room for it, the one before is still there.
        await cache.put(path, response.clone()).catch(() => {});
      }
      return response;
    });
    const failure = answer.catch((error) => {
      if (kept && !init?.signal?.aborted) return kept;
      throw error;
    });
    let stopWaiting = () => {};
    const late = new Promise<Response>((resolve, reject) => {
      const giveUp = () => {
        isLate = true;
        connection.set(false);
        if (kept) resolve(kept);
        else reject(new TypeError("The server takes too long"));
      };
      const timer = setTimeout(giveUp, kept ? patience : limitMs);
      let awayTimer: ReturnType<typeof setTimeout> | undefined;
      const shorten = () => {
        clearTimeout(awayTimer);
        if (!connection.isOnline && !kept) awayTimer = setTimeout(giveUp, awayLimitMs);
      };
      shorten();
      const unsubscribe = connection.subscribe(shorten);
      stopWaiting = () => {
        clearTimeout(timer);
        clearTimeout(awayTimer);
        unsubscribe();
      };
    });
    return Promise.race([failure, late]).finally(stopWaiting);
  };
}
