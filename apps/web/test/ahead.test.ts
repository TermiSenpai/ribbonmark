import { expect, test } from "vitest";
import { otherPlace, rememberAnswer } from "../src/reading/ahead.ts";
import { memoryStorage } from "./helpers.ts";

const ahead = {
  chapterId: "14",
  number: "14",
  readAt: "2026-01-01T10:00:00.000Z",
  device: "phone",
} as const;
const chapter = { workId: "w", position: null, ahead };
const here = (more: object = {}) => ({ storage: memoryStorage(), isOwn: () => false, ...more });

test("the place of another device is offered once for each chapter", () => {
  const device = here();
  expect(otherPlace(chapter, device)).toBe(ahead);
  rememberAnswer(device.storage, "w", "14");
  expect(otherPlace(chapter, device)).toBeNull();
  expect(otherPlace({ ...chapter, ahead: { ...ahead, chapterId: "16" } }, device)).not.toBeNull();
  expect(otherPlace({ ...chapter, workId: "other" }, device)).toBe(ahead);
});

test("nothing is offered for what was read here, or on reading a chapter again", () => {
  expect(otherPlace(chapter, here({ isOwn: () => true }))).toBeNull();
  expect(otherPlace({ ...chapter, ahead: null }, here())).toBeNull();
  const position = { finished: true, readAt: ahead.readAt } as never;
  expect(otherPlace({ ...chapter, position }, here())).toBeNull();
});
