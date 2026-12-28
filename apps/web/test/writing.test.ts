// @vitest-environment jsdom
import type { Draft, DraftInput } from "@app/api-contract";
import { MAX_PICTURE_BYTES } from "@app/api-contract";
import type { Block, ContentDocument } from "@app/content";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { findingsOf } from "../src/writing/checks.ts";
import { DraftKeeper } from "../src/writing/draft-keeper.ts";
import { checkSize } from "../src/writing/file-limits.ts";
import { SessionRegistry, WritingSession } from "../src/writing/session.ts";
import { memoryStorage } from "./helpers.ts";

const ASSET = "0b9e4f6e-6a57-4c1c-9d3a-0f4f8f6f7a11";
const chapter = (...blocks: Block[]): ContentDocument => ({ version: 1, blocks, footnotes: [] });
const paragraph = (id: string, text: string): Block => ({
  type: "paragraph",
  id,
  content: text ? [{ type: "text", text }] : [],
});
const picture = (id: string, alt: string, src = ASSET): Block => ({
  type: "media",
  id,
  media: { kind: "image", src, alt },
});

test("a chapter with everything in place has nothing to say before publishing", () => {
  expect(findingsOf(chapter(paragraph("a", "Hi"), picture("b", "A boat")), 0)).toEqual([]);
});

test("says what a reader would miss, and where it is", () => {
  const inQuote: Block = { type: "quote", id: "q", blocks: [picture("deep", "")] };
  const gallery: Block = {
    type: "gallery",
    id: "g",
    items: [
      { kind: "image", src: ASSET, alt: " " },
      { kind: "image", src: "media/lost.png", alt: "Lost" },
    ],
  };
  expect(findingsOf(chapter(paragraph("a", "Hi"), inQuote, gallery), 1)).toEqual([
    { kind: "uploads", count: 1 },
    { kind: "alt", count: 2, blockId: "deep" },
    { kind: "missing", count: 1, blockId: "g" },
  ]);
});

test("empty lines are not a chapter", () => {
  expect(findingsOf(chapter(paragraph("a", ""), paragraph("b", "  ")), 0)).toEqual([
    { kind: "empty", count: 1 },
  ]);
});

test("a picture that weighs too much is refused before sending it", () => {
  expect(checkSize({ type: "image/png", size: MAX_PICTURE_BYTES })).toBeNull();
  expect(checkSize({ type: "image/png", size: MAX_PICTURE_BYTES + 1 })).toBe(MAX_PICTURE_BYTES);
  expect(checkSize({ type: "video/mp4", size: MAX_PICTURE_BYTES + 1 })).toBeNull();
});

const draft: Draft = {
  chapterId: "c1",
  workId: "w1",
  title: "The radio",
  document: chapter(paragraph("a", "Hi")),
  version: 1,
  savedAt: null,
  published: true,
};

function setUp() {
  const saved: DraftInput[] = [];
  const server = {
    isDown: false,
    getDraft: async () => draft,
    discardDraft: async () => {},
    publishChapter: async (_: string, version: number) => ({ version }),
    saveDraft: async (_: string, input: DraftInput) => {
      if (server.isDown) throw new Error("down");
      saved.push(input);
      return { version: saved.length + 1, savedAt: "2026-01-01T00:00:00.000Z" };
    },
  };
  let finishUpload = (_: { kind: "image"; src: string }) => {};
  const registry = new SessionRegistry();
  const open = () =>
    registry.open("c1", async () => {
      const keeper = new DraftKeeper(memoryStorage(), server, draft);
      return new WritingSession(keeper, draft, {
        createId: () => crypto.randomUUID(),
        placeholders: { empty: "", line: "" },
        upload: () => new Promise((resolve) => (finishUpload = resolve)),
        onUploadError: () => {},
      });
    });
  return { saved, server, registry, open, finish: () => finishUpload({ kind: "image", src: ASSET }) };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("the title and the text are saved together", async () => {
  const { open, saved } = setUp();
  const session = await open();
  session.setTitle("The new radio");
  expect(session.getTitle()).toBe("The new radio");
  await vi.advanceTimersByTimeAsync(1100);
  expect(saved.at(-1)).toMatchObject({ title: "The new radio", document: draft.document });
});

test("showing a text that the server already has does not save it again", async () => {
  const { open, saved } = setUp();
  const session = await open();
  session.show({ title: "Another", document: chapter(paragraph("z", "Other")) });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(session.getTitle()).toBe("Another");
  expect(session.editor.document()).toEqual(chapter(paragraph("z", "Other")));
  expect(saved).toEqual([]);
});

test("a file that was on its way when the chapter was closed gets to its place", async () => {
  vi.useRealTimers();
  const { open, saved, registry, finish } = setUp();
  const session = await open();
  const adding = session.addFiles([new File(["x"], "boat.png", { type: "image/png" })]);
  expect(session.uploading).toBe(1);
  registry.close(session);
  expect(await open()).toBe(session);
  registry.close(session);
  finish();
  await adding;
  await vi.waitFor(
    () => expect(saved.flatMap(({ document }) => document.blocks.map(({ type }) => type))).toContain("media"),
    3000,
  );
  await vi.waitFor(() => expect(registry.size).toBe(0), 3000);
});

test("a closed chapter is kept while the server does not have it", async () => {
  const { open, server, registry } = setUp();
  const session = await open();
  server.isDown = true;
  session.setTitle("Changed");
  registry.close(session);
  await vi.advanceTimersByTimeAsync(1100);
  expect(registry.size).toBe(1);
  expect(await open()).toBe(session);
  registry.close(session);
  server.isDown = false;
  await vi.advanceTimersByTimeAsync(5100);
  expect(registry.size).toBe(0);
});
