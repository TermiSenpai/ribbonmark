import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { ImportReader } from "../src/importing/reader.ts";
import type { Task } from "../src/importing/worker.ts";
import { temporaryFolder } from "./helpers.ts";

/** Reads with a program that does what it is told. */
async function readerOf(program: string, readMs: number) {
  const workerFile = join(await temporaryFolder(), "worker.mjs");
  await writeFile(workerFile, program);
  const reader = new ImportReader({ workerFile, limits: { readMs, memoryMb: 64 } });
  onTestFinished(() => reader.stop());
  return reader;
}
const task: Task = { type: "read", folder: "", first: 0, files: [], container: "pdf" };

test("a long reading goes on while it tells how it goes, and is given up when it is silent", async () => {
  const program = (steps: number) => `process.on("message", () => {
    let step = 0;
    const timer = setInterval(() => {
      if (++step <= ${steps}) return process.send({ progress: step / 10 });
      clearInterval(timer);
      if (step === 11) process.send({ result: [] });
    }, 450);
  });`;
  const parts: number[] = [];
  // Less than the whole reading takes, and enough to start a program in a busy computer.
  const talks = await readerOf(program(10), 4000);
  const stops = await readerOf(program(2), 4000);
  await Promise.all([
    expect(talks.run(task, (part) => parts.push(part))).resolves.toEqual([]),
    expect(stops.run(task)).rejects.toMatchObject({ code: "import.tooLarge" }),
  ]);
  expect(parts).toHaveLength(10);
}, 20_000);
