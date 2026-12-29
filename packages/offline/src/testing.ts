/** The caches of a browser, in memory. Only for tests. */
export class MemoryCaches implements CacheStorage {
  private readonly all = new Map<string, MemoryCache>();

  async open(name: string): Promise<Cache> {
    const cache = this.all.get(name) ?? new MemoryCache();
    this.all.set(name, cache);
    return cache;
  }
  has = async (name: string) => this.all.has(name);
  delete = async (name: string) => this.all.delete(name);
  keys = async () => [...this.all.keys()];
  async match(request: RequestInfo | URL) {
    for (const cache of this.all.values()) {
      const found = await cache.match(request);
      if (found) return found;
    }
    return undefined;
  }
}

const HOST = "http://localhost";
const urlOf = (request: RequestInfo | URL) =>
  new URL(request instanceof Request ? request.url : String(request), HOST).href;

class MemoryCache implements Cache {
  private readonly entries = new Map<string, Response>();

  match = async (request: RequestInfo | URL) => this.entries.get(urlOf(request))?.clone();
  async put(request: RequestInfo | URL, response: Response) {
    this.entries.set(urlOf(request), response.clone());
  }
  delete = async (request: RequestInfo | URL) => this.entries.delete(urlOf(request));
  keys = async () => [...this.entries.keys()].map((url) => new Request(url));
  matchAll = async () => [...this.entries.values()].map((response) => response.clone());
  add = async () => {
    throw new Error("Not used");
  };
  addAll = async () => {
    throw new Error("Not used");
  };
}
