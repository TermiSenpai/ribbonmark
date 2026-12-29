import { ApiError, type PositionInput } from "@app/api-contract";
import { expect, test, vi } from "vitest";
import { PositionStore } from "../src/reading/positions.ts";
import { memoryStorage } from "./helpers.ts";

const position = (charOffset: number, readAt: string): PositionInput => ({
  locator: {
    chapterId: "c1",
    contentRevision: 1,
    chapterProgress: 0.5,
    target: { type: "block", blockId: "b", charOffset },
  },
  readAt,
  finished: false,
});

test("the most recent position wins, here or on the server", () => {
  const store = new PositionStore(memoryStorage(), async () => {});
  const old = position(1, "2026-01-01T10:00:00.000Z");
  const recent = position(2, "2026-01-02T10:00:00.000Z");
  expect(store.latest("c1", old)).toBe(old);
  void store.save(recent);
  expect(store.latest("c1", old)).toEqual(recent);
  expect(store.latest("c1", { ...recent, readAt: "2026-01-03T10:00:00.000Z" })?.readAt).toBe(
    "2026-01-03T10:00:00.000Z",
  );
  expect(store.latest("other", null)).toBeNull();
});

test("what could not be sent is kept and sent later", async () => {
  const send = vi
    .fn<(id: string, input: PositionInput) => Promise<void>>()
    .mockRejectedValueOnce(new Error("offline"));
  const store = new PositionStore(memoryStorage(), send);
  expect(await store.save(position(9, "2026-01-01T10:00:00.000Z"))).toBe(false);
  send.mockResolvedValue();
  await store.sendPending();
  await store.sendPending();
  expect(send).toHaveBeenCalledTimes(2);
  expect(store.latest("c1", null)?.locator.target).toMatchObject({ charOffset: 9 });
});

test("an answer that arrives late does not mark a newer position as sent", async () => {
  let finish = () => {};
  const send = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const store = new PositionStore(memoryStorage(), send);
  const first = store.save(position(1, "2026-01-01T10:00:00.000Z"));
  const finishFirst = finish;
  void store.save(position(2, "2026-01-01T10:00:05.000Z")).catch(() => {});
  finishFirst();
  await first;
  void store.sendPending();
  expect(send).toHaveBeenCalledTimes(3);
});

test("a place in a chapter that is gone is not sent for ever", async () => {
  const send = vi.fn(async () => {
    throw new ApiError("notFound");
  });
  const store = new PositionStore(memoryStorage(), send);
  await store.save(position(1, "2026-01-01T10:00:00.000Z"));
  await store.sendPending();
  expect(send).toHaveBeenCalledTimes(1);
});

test("the places that wait are known with their work", async () => {
  const send = vi.fn(async () => {
    throw new ApiError("network");
  });
  const storage = memoryStorage();
  const store = new PositionStore(storage, send);
  const place = position(1, "2026-01-01T10:00:00.000Z");
  await store.save(place, { workId: "w1" });
  expect(new PositionStore(storage, send).waiting()).toEqual([{ workId: "w1", position: place }]);
  send.mockResolvedValue(undefined as never);
  await store.sendPending();
  expect(store.waiting()).toEqual([]);
  expect(store.isOwn("c1", "2026-01-01T10:00:00.000Z")).toBe(true);
  expect(store.isOwn("c1", "2026-01-01T11:00:00.000Z")).toBe(false);
});

test("damaged storage is ignored", () => {
  const storage = memoryStorage();
  storage.setItem("position:c1", "{oops");
  expect(new PositionStore(storage, async () => {}).latest("c1", null)).toBeNull();
});

test("a place from before the work was started again does not count", () => {
  const store = new PositionStore(memoryStorage(), async () => {});
  const old = position(1, "2026-01-01T10:00:00.000Z");
  void store.save(old);
  expect(store.latest("c1", null, "2026-01-02T10:00:00.000Z")).toBeNull();
  const recent = position(2, "2026-01-03T10:00:00.000Z");
  void store.save(recent);
  expect(store.latest("c1", null, "2026-01-02T10:00:00.000Z")).toEqual(recent);
});
