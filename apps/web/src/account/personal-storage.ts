/** What was kept for the only reader there was, before the app had accounts. */
const OLD_KEYS = /^(?:position|session|note|draft):/;

/**
 * The storage of the device, as if only one person used it. Until somebody comes in it is empty and cannot be
 * written.
 */
export class PersonalStorage implements Storage {
  private readonly device: Storage;
  private prefix: string | null = null;
  private known: { total: number; keys: string[] } | null = null;

  constructor(device: Storage) {
    this.device = device;
  }

  open(personId: string) {
    this.prefix = `person:${personId}:`;
    this.known = null;
    for (const key of allKeys(this.device)) {
      if (!OLD_KEYS.test(key)) continue;
      const value = this.device.getItem(key);
      try {
        if (value !== null) this.device.setItem(this.prefix + key, value);
        this.device.removeItem(key);
      } catch {
        // There is no room for both: it stays where it was, for the next time.
      }
    }
  }

  get length() {
    return this.keys().length;
  }

  key(index: number) {
    return this.keys()[index] ?? null;
  }

  getItem(key: string) {
    return this.prefix === null ? null : this.device.getItem(this.prefix + key);
  }

  setItem(key: string, value: string) {
    if (this.prefix === null) throw new Error("Nobody has come in");
    this.device.setItem(this.prefix + key, value);
    this.known = null;
  }

  removeItem(key: string) {
    if (this.prefix === null) return;
    this.device.removeItem(this.prefix + key);
    this.known = null;
  }

  clear() {
    for (const key of this.keys()) this.removeItem(key);
  }

  /** They are looked for again only when something has come in or gone out: there is one for every chapter. */
  private keys(): string[] {
    const { prefix, device } = this;
    if (prefix === null) return [];
    if (this.known?.total !== device.length) {
      const keys = allKeys(device).flatMap((key) =>
        key.startsWith(prefix) ? [key.slice(prefix.length)] : [],
      );
      this.known = { total: device.length, keys };
    }
    return this.known.keys;
  }
}

const allKeys = (storage: Storage) =>
  Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key) => key !== null);
