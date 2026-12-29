import { expect, test } from "vitest";
import { fileKind, sizeText } from "../src/connectors/files.ts";

test("a file says what it is and how much it takes", () => {
  expect(["01.md", "media/a.JPG", "b.webm", "c.mp3", "d.es.vtt"].map(fileKind)).toEqual([
    "text",
    "image",
    "video",
    "audio",
    "captions",
  ]);
  expect([0, 820, 15_400, 1_240_000, 3_000_000_000].map((bytes) => sizeText(bytes, "es"))).toEqual([
    "0\u00a0B",
    "820\u00a0B",
    "15\u00a0kB",
    "1,2\u00a0MB",
    "3\u00a0GB",
  ]);
});
