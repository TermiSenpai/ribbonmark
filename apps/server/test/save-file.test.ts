import fs from "node:fs";
import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { saveFile } from "../src/save-file.ts";
import { temporaryFolder } from "./helpers.ts";

afterEach(() => vi.restoreAllMocks());

test("a file is written whole", async () => {
  const path = join(await temporaryFolder(), "book");
  const parts = async function* () {
    yield Buffer.from("one ");
    yield Buffer.from("two");
  };
  await saveFile(parts(), path);
  expect(await readFile(path, "utf8")).toBe("one two");
});

test("when it fails, the disk has finished with the file and it can be deleted", async () => {
  // A slow disk: the reading fails before the file is open.
  const open = fs.open as (...args: unknown[]) => void;
  vi.spyOn(fs, "open").mockImplementation(((...args: unknown[]) => {
    setTimeout(() => open(...args), 50);
  }) as typeof fs.open);
  const folder = await temporaryFolder();
  const path = join(folder, "book");
  const failing = async function* () {
    yield Buffer.from("half");
    throw new Error("cut");
  };
  await expect(saveFile(failing(), path)).rejects.toThrow("cut");
  await rm(path, { force: true });
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(await readdir(folder)).toEqual([]);
});
