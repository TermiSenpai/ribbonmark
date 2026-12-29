import { expect, test } from "vitest";
import type { Download } from "../src/offline/downloads.ts";
import { finishedSince } from "../src/offline/finished.ts";
import { whyNot } from "../src/offline/notices.ts";

const page = { isSecure: true, hasPush: true, isInSafari: false, permission: "default" } as const;

test("a device that cannot receive notices is told why", () => {
  expect(whyNot(page)).toBeNull();
  expect(whyNot({ ...page, isSecure: false, hasPush: false })).toBe("insecure");
  expect(whyNot({ ...page, hasPush: false })).toBe("unsupported");
  expect(whyNot({ ...page, hasPush: false, isInSafari: true })).toBe("install");
  expect(whyNot({ ...page, permission: "denied" })).toBe("blocked");
});

test("a download is told when it ends, not when it was already there", () => {
  const inState = (state: Download["state"]) => ({ workId: "a", title: "A", state });
  const working = inState("working");
  const ready = inState("ready");
  expect(finishedSince([working], [ready])).toEqual([ready]);
  expect(finishedSince([ready], [ready])).toEqual([]);
  expect(finishedSince([], [ready])).toEqual([]);
  expect(finishedSince([working], [inState("paused")])).toEqual([]);
});
