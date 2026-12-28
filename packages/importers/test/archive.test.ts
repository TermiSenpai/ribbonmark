import { expect, test } from "vitest";
import { openArchive } from "../src/index.ts";
import { zip } from "./zip.ts";

const failure = (task: Promise<unknown>) =>
  task.then(
    () => "opened",
    (error: { code?: string }) => error.code,
  );

test("lists its files and reads each one when it is asked for", async () => {
  const archive = await openArchive(
    await zip({ "a/uno.txt": "Uno", "__MACOSX/a/uno.txt": "x", "a/.DS_Store": "x", "Ñ.txt": "Dos" }),
  );
  expect(archive.paths).toEqual(["a/uno.txt", "Ñ.txt"]);
  expect((await archive.read("a/uno.txt")).toString()).toBe("Uno");
  expect(archive.has("A/UNO.TXT")).toBe(true);
  await expect(archive.read("no.txt")).rejects.toMatchObject({ code: "import.damaged" });
  archive.close();
});

test("what is not a ZIP, or only half of it, is damaged", async () => {
  const whole = await zip({ "a.txt": "a".repeat(5000) });
  expect(await failure(openArchive(Buffer.from("hola")))).toBe("import.damaged");
  expect(await failure(openArchive(whole.subarray(0, whole.length - 40)))).toBe("import.damaged");
});

test("a name that leaves the folder is refused", async () => {
  const good = await zip({ "aa/aa/a.txt": "x" }, false);
  const evil = Buffer.from(good.toString("latin1").replaceAll("aa/aa/a.txt", "../../a.txt"), "latin1");
  expect(await failure(openArchive(evil))).toBe("import.damaged");
});

test("a bomb is refused before opening it", async () => {
  const bomb = await zip({ "a.html": "a".repeat(3_000_000), "b.html": "b".repeat(3_000_000) });
  expect(await failure(openArchive(bomb, { totalBytes: 5_000_000 }))).toBe("import.tooLarge");
  expect(await failure(openArchive(await zip({ a: "", b: "", c: "" }), { files: 2 }))).toBe(
    "import.tooLarge",
  );
  const archive = await openArchive(bomb, { textBytes: 1_000_000 });
  expect(await failure(archive.read("a.html"))).toBe("import.tooLarge");
});

test("a file that says it is smaller than it is does not get in", async () => {
  const lying = await zip({ "a.txt": "a".repeat(100_000) });
  const size = Buffer.alloc(4);
  size.writeUInt32LE(100_000);
  for (let at = lying.indexOf(size); at !== -1; at = lying.indexOf(size, at + 1)) lying.writeUInt32LE(10, at);
  const archive = await openArchive(lying);
  expect(await failure(archive.read("a.txt"))).toBe("import.damaged");
});

test("a file with a password is protected", async () => {
  const locked = await zip({ "a.txt": "hola" });
  // The first bit of the flags, in the list of files and before the file itself.
  const directory = locked.indexOf(Buffer.from([0x50, 0x4b, 1, 2]));
  locked[directory + 8]! |= 1;
  locked[6]! |= 1;
  expect(await failure(openArchive(locked))).toBe("import.protected");
});
