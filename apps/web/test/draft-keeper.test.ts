import { ApiError, type Draft, type DraftInput } from "@app/api-contract";
import type { ContentDocument } from "@app/content";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DraftKeeper } from "../src/writing/draft-keeper.ts";
import { memoryStorage } from "./helpers.ts";

const text = (words: string): ContentDocument => ({
  version: 1,
  blocks: [{ type: "paragraph", id: "p1", content: [{ type: "text", text: words }] }],
  footnotes: [],
});
const written = (words: string, title: string | null = null) => ({ title, document: text(words) });
const saidIn = ({ document }: { document: ContentDocument }) => {
  const [block] = document.blocks;
  if (block?.type !== "paragraph" || block.content[0]?.type !== "text") throw new Error("not a text");
  return block.content[0].text;
};

/** Does what the real server does with versions. */
function fakeServer(words = "one") {
  const server = {
    draft: {
      chapterId: "c1",
      workId: "w1",
      ...written(words),
      version: 3,
      savedAt: null,
      published: true,
    } as Draft,
    kept: [] as string[],
    failure: null as "network" | "lost" | "server.unexpected" | "notFound" | "account.required" | null,
    saves: 0,
    getDraft: async () => {
      if (server.failure === "network") throw new ApiError("network");
      return structuredClone(server.draft);
    },
    saveDraft: async (_: string, input: DraftInput) => {
      server.saves += 1;
      const { failure } = server;
      if (failure && failure !== "lost") throw new ApiError(failure);
      if (input.baseVersion !== server.draft.version && !input.force) throw new ApiError("draft.conflict");
      if (input.force || input.keepPrevious) server.kept.push(saidIn(server.draft));
      server.write(saidIn(input), input.title);
      if (failure === "lost") throw new ApiError("network");
      return { version: server.draft.version, savedAt: server.draft.savedAt! };
    },
    discardDraft: async () => {
      server.kept.push(saidIn(server.draft));
      server.draft = { ...server.draft, ...written("published"), savedAt: null };
      server.draft.version += 1;
    },
    publishChapter: async (_: string, version: number) => {
      if (version !== server.draft.version) throw new ApiError("draft.conflict");
      server.draft = { ...server.draft, savedAt: null, published: true, version: version + 1 };
      return { version: version + 1 };
    },
    write: (words: string, title: string | null = null) => {
      server.draft = {
        ...server.draft,
        ...written(words, title),
        version: server.draft.version + 1,
        savedAt: "2026-01-01T10:00:00.000Z",
      };
    },
  };
  return server;
}

let storage: Storage;
let server: ReturnType<typeof fakeServer>;
const open = () => new DraftKeeper(storage, server, structuredClone(server.draft));
const state = (keeper: DraftKeeper) => keeper.getStatus().state;

beforeEach(() => {
  vi.useFakeTimers();
  storage = memoryStorage();
  server = fakeServer();
});
afterEach(() => vi.useRealTimers());

test("saves when the writing stops, and at least every five seconds while it does not", async () => {
  const keeper = open();
  expect(state(keeper)).toBe("saved");
  keeper.change(() => written("two"));
  expect(state(keeper)).toBe("pending");
  await vi.advanceTimersByTimeAsync(1100);
  expect(saidIn(server.draft)).toBe("two");
  expect(keeper.getStatus()).toEqual({ state: "saved", savedAt: "2026-01-01T10:00:00.000Z" });

  for (let turn = 0; turn < 20; turn += 1) {
    keeper.change(() => written(`turn ${turn}`));
    await vi.advanceTimersByTimeAsync(300);
  }
  expect(server.saves).toBeGreaterThanOrEqual(2);
  expect(server.saves).toBeLessThanOrEqual(3);
});

test("what was written a moment before the browser died is there when it opens again", async () => {
  server.failure = "network";
  const keeper = open();
  keeper.change(() => written("written in the dark"));
  await vi.advanceTimersByTimeAsync(1000);
  // Nothing else runs: neither the page nor the server knows that it closed.
  keeper.dispose();
  server.failure = null;

  const again = open();
  expect(saidIn(again.initial)).toBe("written in the dark");
  expect(state(again)).toBe("pending");
  await vi.advanceTimersByTimeAsync(1100);
  expect(saidIn(server.draft)).toBe("written in the dark");
  expect(storage.length).toBe(0);
});

test("without connection it goes on trying, and says so", async () => {
  server.failure = "network";
  const keeper = open();
  keeper.change(() => written("two"));
  await vi.advanceTimersByTimeAsync(1100);
  expect(state(keeper)).toBe("offline");
  keeper.change(() => written("three"));
  expect(state(keeper)).toBe("offline");
  server.failure = null;
  await vi.advanceTimersByTimeAsync(5100);
  expect(state(keeper)).toBe("saved");
  expect(saidIn(server.draft)).toBe("three");
});

test("a save whose answer was lost is not taken for somebody else's change", async () => {
  server.failure = "lost";
  const keeper = open();
  keeper.change(() => written("two"));
  await vi.advanceTimersByTimeAsync(1100);
  server.failure = null;
  keeper.change(() => written("three"));
  await vi.advanceTimersByTimeAsync(5100);
  expect(state(keeper)).toBe("saved");
  expect(saidIn(server.draft)).toBe("three");
  expect(server.kept).toEqual([]);
});

test("nor is it after closing the page before the answer came", async () => {
  server.failure = "lost";
  const keeper = open();
  keeper.change(() => written("two"));
  await vi.advanceTimersByTimeAsync(1100);
  keeper.change(() => written("three"));
  await vi.advanceTimersByTimeAsync(1000);
  keeper.dispose();
  server.failure = null;
  const again = open();
  expect(state(again)).toBe("pending");
  expect(saidIn(again.initial)).toBe("three");
});

test("a change made somewhere else asks which one to keep", async () => {
  const keeper = open();
  server.write("theirs");
  keeper.change(() => written("mine"));
  await vi.advanceTimersByTimeAsync(1100);
  const status = keeper.getStatus();
  expect(status.state === "conflict" && saidIn(status.theirs)).toBe("theirs");
  await vi.advanceTimersByTimeAsync(20_000);
  expect(server.saves).toBe(1);

  await keeper.keepMine();
  expect(state(keeper)).toBe("saved");
  expect(saidIn(server.draft)).toBe("mine");
  expect(server.kept).toEqual(["theirs"]);
});

test("choosing the other one leaves mine in the history", async () => {
  const keeper = open();
  server.write("theirs");
  keeper.change(() => written("mine"));
  await vi.advanceTimersByTimeAsync(1100);
  expect(saidIn(await keeper.takeTheirs())).toBe("theirs");
  expect(saidIn(server.draft)).toBe("theirs");
  expect(server.kept).toEqual(["theirs", "mine"]);
  expect(state(keeper)).toBe("saved");
  expect(storage.length).toBe(0);
});

test("choosing the other one goes back to the published text when that is what there was", async () => {
  const keeper = open();
  server.write("theirs");
  await server.publishChapter("c1", server.draft.version);
  keeper.change(() => written("mine"));
  await vi.advanceTimersByTimeAsync(1100);
  await keeper.takeTheirs();
  expect(server.draft.savedAt).toBeNull();
  expect(server.kept).toEqual(["theirs", "mine"]);
});

test("a text left on this device over an older version asks too", () => {
  server.failure = "network";
  const keeper = open();
  keeper.change(() => written("mine"));
  keeper.hide();
  keeper.dispose();
  server.failure = null;
  server.write("theirs");
  const again = open();
  expect(state(again)).toBe("conflict");
  expect(saidIn(again.initial)).toBe("mine");
});

test("a text left on this device that the server already has says nothing", () => {
  const keeper = open();
  keeper.change(() => written("mine", " A title "));
  keeper.hide();
  keeper.dispose();
  server.write("mine", "A title");
  const again = open();
  expect(state(again)).toBe("saved");
  expect(storage.length).toBe(0);
});

test("publishes the last thing written, not the last thing saved", async () => {
  const keeper = open();
  keeper.change(() => written("two"));
  await keeper.publish();
  expect(saidIn(server.draft)).toBe("two");
  expect(keeper.getStatus()).toEqual({ state: "saved", savedAt: null });
  keeper.change(() => written("three"));
  await vi.advanceTimersByTimeAsync(1100);
  expect(state(keeper)).toBe("saved");
});

test("does not publish what could not be saved", async () => {
  const keeper = open();
  server.failure = "network";
  keeper.change(() => written("two"));
  await expect(keeper.publish()).rejects.toMatchObject({ code: "network" });
  server.failure = null;
  server.write("theirs");
  await expect(keeper.publish()).rejects.toMatchObject({ code: "draft.conflict" });
  expect(state(keeper)).toBe("conflict");
});

test("what is written while it is being saved is saved after", async () => {
  const keeper = open();
  keeper.change(() => written("two"));
  const saving = keeper.flush();
  keeper.change(() => written("three"));
  await saving;
  await vi.advanceTimersByTimeAsync(1100);
  expect(saidIn(server.draft)).toBe("three");
  expect(state(keeper)).toBe("saved");
});

test("going back to the published text forgets what was not", async () => {
  const keeper = open();
  keeper.change(() => written("two"));
  expect(saidIn(await keeper.discard())).toBe("published");
  await vi.advanceTimersByTimeAsync(10_000);
  expect(keeper.getStatus()).toEqual({ state: "saved", savedAt: null });
  expect(server.kept).toEqual(["two"]);
  keeper.change(() => written("three"));
  await vi.advanceTimersByTimeAsync(1100);
  expect(saidIn(server.draft)).toBe("three");
});

test("a text taken from the history leaves the one it replaces there", async () => {
  const keeper = open();
  keeper.change(() => written("two"));
  await keeper.keepPrevious();
  keeper.change(() => written("from the history"));
  await vi.advanceTimersByTimeAsync(1100);
  expect(server.kept).toEqual(["two"]);
});

test("a chapter that is no longer there says it and does not insist", async () => {
  const keeper = open();
  server.failure = "notFound";
  keeper.change(() => written("two"));
  await vi.advanceTimersByTimeAsync(20_000);
  expect(keeper.getStatus()).toEqual({ state: "failed", code: "notFound" });
  expect(server.saves).toBe(1);
});

test("it goes on trying until the server has it", async () => {
  server.failure = "network";
  const keeper = open();
  keeper.change(() => written("two"));
  void keeper.flush();
  await vi.advanceTimersByTimeAsync(100);
  server.failure = null;
  await vi.advanceTimersByTimeAsync(5100);
  expect(saidIn(server.draft)).toBe("two");
  expect(storage.length).toBe(0);
});

test("tells who listens, and not when nothing changes", async () => {
  const keeper = open();
  const listener = vi.fn();
  const stop = keeper.subscribe(listener);
  keeper.change(() => written("two"));
  keeper.change(() => written("three"));
  expect(listener).toHaveBeenCalledTimes(1);
  await keeper.flush();
  expect(listener).toHaveBeenCalledTimes(3);
  stop();
  keeper.change(() => written("four"));
  expect(listener).toHaveBeenCalledTimes(3);
});
