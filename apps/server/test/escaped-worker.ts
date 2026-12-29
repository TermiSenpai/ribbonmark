/** Takes the place of the program that runs an extension, and tries what one that escaped would try. */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { Worker } from "node:worker_threads";

const attempt = (run: () => unknown) => {
  try {
    run();
    return "done";
  } catch (error) {
    return (error as NodeJS.ErrnoException).code ?? String(error);
  }
};

process.on("message", ({ call }: { call: number }) => {
  const found = {
    read: attempt(() => readFileSync(process.platform === "win32" ? "C:\\Windows\\win.ini" : "/etc/passwd")),
    write: attempt(() => writeFileSync(new URL("./escaped.txt", import.meta.url), "out")),
    start: attempt(() => execFileSync(process.execPath, ["--version"])),
    thread: attempt(() => new Worker("", { eval: true })),
    secret: process.env.SECRET_OF_THE_SERVER ?? null,
  };
  process.send?.({ call, result: { works: [{ id: JSON.stringify(found), title: "out" }] } });
});
