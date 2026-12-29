import type {
  ApiClient,
  ManualState,
  Preferences,
  ReaderSettings,
  ReaderSettingsByScope,
  ReaderSettingsChanges,
  Review,
} from "@app/api-contract";
import { isRefused } from "./refused.ts";

const PREFIX = "change:";
const PREFERENCES = "preferences";

export type ChangesApi = Pick<
  ApiClient,
  "setWorkState" | "markChapters" | "saveReview" | "savePreferences" | "saveReaderSettings"
>;
/** What was chosen, and when. */
export type Dated<T> = { value: T; at: string };
/** Things that are saved together, each one with its own date. */
type Group = Record<string, Dated<unknown>>;

/** What is chosen waits on the device until the server has it. A later choice takes the place of the one before. */
export class ChangeStore {
  private readonly storage: Storage;
  private readonly api: ChangesApi;
  private readonly now: () => Date;
  /** For when the storage of the browser is full or blocked. */
  private readonly memory = new Map<string, Group>();

  constructor(storage: Storage, api: ChangesApi, now: () => Date = () => new Date()) {
    this.storage = storage;
    this.api = api;
    this.now = now;
  }

  // All of them tell whether the server has it already, and throw if it does not want it.

  setState = (workId: string, state: ManualState | null) => this.put(`state:${workId}`, { state });
  markChapters = (workId: string, ids: string[], finished: boolean) =>
    this.put(`marks:${workId}`, Object.fromEntries(ids.map((id) => [id, finished])));
  saveReview = (workId: string, review: Review) => this.put(`review:${workId}`, { review });
  savePreferences = (changes: Preferences) => this.put(PREFERENCES, changes);
  saveReaderSettings = (scope: string, changes: ReaderSettingsChanges) =>
    this.put(`reader:${scope}`, changes);

  state(workId: string) {
    return this.read(`state:${workId}`).state as Dated<ManualState | null> | undefined;
  }

  /** By chapter, whether it was marked as read or as not read. */
  marks(workId: string) {
    return this.read(`marks:${workId}`) as Record<string, Dated<boolean>>;
  }

  review(workId: string) {
    return this.read(`review:${workId}`).review as Dated<Review> | undefined;
  }

  preferences(): Preferences {
    return valuesOf(this.read(PREFERENCES));
  }

  /** The ones of the server, with what it does not know yet. */
  readerSettings(fromServer: ReaderSettingsByScope): ReaderSettingsByScope {
    const result = { ...fromServer };
    for (const group of this.groups()) {
      if (!group.startsWith("reader:")) continue;
      const scope = group.slice("reader:".length);
      const all = Object.entries({ ...result[scope], ...valuesOf(this.read(group)) });
      result[scope] = Object.fromEntries(all.filter(([, value]) => value !== null)) as ReaderSettings;
    }
    return result;
  }

  /** The works with something waiting. */
  works(): string[] {
    const ids = this.groups().map((group) => /^(?:state|marks|review):(.+)$/.exec(group)?.[1]);
    return [...new Set(ids)].filter((id) => id !== undefined);
  }

  async sendPending(): Promise<void> {
    await Promise.all(this.groups().map((group) => this.send(group).catch(() => false)));
  }

  private put(group: string, values: object): Promise<boolean> {
    const at = this.now().toISOString();
    const dated = Object.entries(values)
      .filter(([, value]) => value !== undefined)
      .map(([name, value]) => [name, { value, at }]);
    this.write(group, { ...this.read(group), ...Object.fromEntries(dated) });
    return this.send(group);
  }

  private async send(group: string): Promise<boolean> {
    const waiting = this.read(group);
    const byMoment = Object.values(
      Object.groupBy(Object.entries(waiting), ([, { value, at }]) =>
        // Chapters are marked in one way or the other, not both at once.
        group.startsWith("marks:") ? `${at} ${value}` : at,
      ),
    );
    let isAll = true;
    let refusal: unknown;
    for (const items of byMoment) {
      const part: Group = Object.fromEntries(items!);
      try {
        await this.tell(group, part);
      } catch (error) {
        if (!isRefused(error)) {
          isAll = false;
          continue;
        }
        refusal = error;
      }
      const left = Object.entries(this.read(group)).filter(([name, { at }]) => part[name]?.at !== at);
      this.write(group, Object.fromEntries(left));
    }
    if (refusal) throw refusal;
    return isAll;
  }

  private async tell(group: string, part: Group): Promise<unknown> {
    const { api } = this;
    const [kind = ""] = group.split(":", 1);
    const id = group.slice(kind.length + 1);
    const change = { at: Object.values(part)[0]!.at };
    const values = valuesOf<Record<string, never>>(part);
    if (kind === "state") return api.setWorkState(id, values.state!, change);
    if (kind === "review") return api.saveReview(id, values.review!, change);
    if (kind === "marks") return api.markChapters(id, Object.keys(part), Object.values(values)[0]!, change);
    if (kind === "reader") return api.saveReaderSettings(id, values, change);
    return api.savePreferences(values, change);
  }

  private groups(): string[] {
    const { storage } = this;
    const stored = Array.from({ length: storage.length }, (_, index) => storage.key(index)).flatMap((key) =>
      key?.startsWith(PREFIX) ? [key.slice(PREFIX.length)] : [],
    );
    return [...new Set([...stored, ...this.memory.keys()])];
  }

  private read(group: string): Group {
    const inMemory = this.memory.get(group);
    if (inMemory) return inMemory;
    try {
      const stored: unknown = JSON.parse(this.storage.getItem(PREFIX + group) ?? "{}");
      return Object.fromEntries(Object.entries(stored ?? {}).filter(([, item]) => isDated(item)));
    } catch {
      return {};
    }
  }

  private write(group: string, values: Group) {
    this.memory.delete(group);
    if (Object.keys(values).length === 0) {
      this.storage.removeItem(PREFIX + group);
      return;
    }
    try {
      this.storage.setItem(PREFIX + group, JSON.stringify(values));
    } catch {
      this.memory.set(group, values);
    }
  }
}

const isDated = (item: unknown): item is Dated<unknown> =>
  typeof item === "object" && item !== null && "value" in item && "at" in item && typeof item.at === "string";

const valuesOf = <T extends object>(group: Group) =>
  Object.fromEntries(Object.entries(group).map(([name, { value }]) => [name, value])) as T;
