import { ApiError, type Change } from "@app/api-contract";
import { expect, test, vi } from "vitest";
import { ChangeStore, type ChangesApi } from "../src/offline/changes.ts";
import { memoryStorage } from "./helpers.ts";

/** A server that notes what it is told, or that is not there. */
function aStore({ storage = memoryStorage(), error }: { storage?: Storage; error?: ApiError } = {}) {
  let answer = error;
  let minute = 0;
  const told: unknown[][] = [];
  const tell =
    (name: string) =>
    async (...args: unknown[]) => {
      if (answer) throw answer;
      told.push([name, ...args.filter((arg) => arg !== undefined)]);
      return {} as never;
    };
  const api = Object.fromEntries(
    ["setWorkState", "markChapters", "saveReview", "savePreferences", "saveReaderSettings"].map((name) => [
      name,
      tell(name),
    ]),
  ) as unknown as ChangesApi;
  const now = () => new Date(Date.UTC(2026, 0, 1, 10, minute++));
  return {
    storage,
    told,
    store: new ChangeStore(storage, api, now),
    answerWith: (error?: ApiError) => {
      answer = error;
    },
  };
}
const at = (minute: number): Change => ({ at: new Date(Date.UTC(2026, 0, 1, 10, minute)).toISOString() });
const away = () => new ApiError("network");

test("a change is sent with its date, and nothing is left waiting", async () => {
  const { store, told } = aStore();
  expect(await store.setState("w1", "paused")).toBe(true);
  expect(told).toEqual([["setWorkState", "w1", "paused", at(0)]]);
  expect(store.state("w1")).toBeUndefined();
  expect(store.works()).toEqual([]);
});

test("without connection it waits on the device, and is sent on coming back with the date it had", async () => {
  const { store, told, storage, answerWith } = aStore({ error: away() });
  expect(await store.setState("w1", "paused")).toBe(false);
  expect(await store.setState("w1", null)).toBe(false);
  await store.saveReview("w2", { rating: 4, text: "" });
  expect(store.state("w1")).toEqual({ value: null, ...at(1) });
  expect(store.works().sort()).toEqual(["w1", "w2"]);

  // The page was closed and opened again.
  const again = aStore({ storage });
  await again.store.sendPending();
  expect(again.told).toContainEqual(["setWorkState", "w1", null, at(1)]);
  expect(again.told).toContainEqual(["saveReview", "w2", { rating: 4, text: "" }, at(2)]);
  expect(again.told).toHaveLength(2);
  expect(again.store.works()).toEqual([]);
  answerWith();
  await store.sendPending();
  expect(told).toEqual([]);
});

test("chapters are sent together when they were marked together", async () => {
  const { store, told, answerWith } = aStore({ error: away() });
  await store.markChapters("w1", ["a", "b", "c"], true);
  await store.markChapters("w1", ["b"], false);
  expect(store.marks("w1")).toEqual({
    a: { value: true, ...at(0) },
    b: { value: false, ...at(1) },
    c: { value: true, ...at(0) },
  });
  answerWith();
  await store.sendPending();
  expect(told).toEqual([
    ["markChapters", "w1", ["a", "c"], true, at(0)],
    ["markChapters", "w1", ["b"], false, at(1)],
  ]);
});

test("each preference and each setting of the reader keeps its own date", async () => {
  const { store, told, answerWith } = aStore({ error: away() });
  await store.savePreferences({ colorMode: "dark", coverSize: "large" });
  await store.savePreferences({ colorMode: "light" });
  await store.saveReaderSettings("all", { theme: "sepia" });
  await store.saveReaderSettings("all", { theme: null });
  expect(store.preferences()).toEqual({ colorMode: "light", coverSize: "large" });
  expect(store.readerSettings({ all: { theme: "night", measure: 60 }, "kind:novel": {} })).toEqual({
    all: { measure: 60 },
    "kind:novel": {},
  });
  answerWith();
  await store.sendPending();
  // The date says which one is the last, so the order does not matter.
  expect(told).toHaveLength(3);
  for (const change of [
    ["savePreferences", { coverSize: "large" }, at(0)],
    ["savePreferences", { colorMode: "light" }, at(1)],
    ["saveReaderSettings", "all", { theme: null }, at(3)],
  ])
    expect(told).toContainEqual(change);
});

test("what the server refuses is said, and is not sent for ever", async () => {
  const { store } = aStore({ error: new ApiError("notFound") });
  await expect(store.setState("gone", "paused")).rejects.toThrow();
  expect(store.works()).toEqual([]);
  const { store: later, answerWith } = aStore({ error: away() });
  await later.setState("gone", "paused");
  answerWith(new ApiError("notFound"));
  await later.sendPending();
  expect(later.works()).toEqual([]);
});

test("a session that ended or a server that fails leaves it waiting", async () => {
  for (const code of ["account.required", "server.unexpected"] as const) {
    const { store } = aStore({ error: new ApiError(code) });
    expect(await store.setState("w1", "paused")).toBe(false);
    expect(store.works()).toEqual(["w1"]);
  }
});

test("a change made while another is being sent is not forgotten", async () => {
  let finish = () => {};
  const setWorkState = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
  let minute = 0;
  const store = new ChangeStore(
    memoryStorage(),
    { setWorkState } as unknown as ChangesApi,
    () => new Date(Date.UTC(2026, 0, 1, 10, minute++)),
  );
  const first = store.setState("w1", "paused");
  const finishFirst = finish;
  void store.setState("w1", "dropped");
  finishFirst();
  await first;
  expect(store.state("w1")?.value).toBe("dropped");
});

test("without room on the device it is still sent", async () => {
  const storage = memoryStorage();
  storage.setItem = () => {
    throw new Error("full");
  };
  const { store, told } = aStore({ storage });
  expect(await store.setState("w1", "paused")).toBe(true);
  expect(told).toHaveLength(1);
});

test("damaged storage is ignored", async () => {
  const storage = memoryStorage();
  storage.setItem("change:state:w1", "{oops");
  storage.setItem("change:marks:w2", '{"a":3}');
  const { store, told } = aStore({ storage });
  expect(store.state("w1")).toBeUndefined();
  await store.sendPending();
  expect(told).toEqual([]);
});
