import { readFile } from "node:fs/promises";
import { asc, eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { openDatabase } from "../src/db/database.ts";
import { chapters, linkedFolders, works } from "../src/db/schema.ts";
import { temporaryFolder } from "./helpers.ts";

const migration = await readFile(new URL("../migrations/0011_front_matter.sql", import.meta.url), "utf8");

test("in a work already imported, what goes before the chapter 1 becomes the 0", async () => {
  const { db, sqlite } = await openDatabase(await temporaryFolder());
  const add = (id: string, titles: (string | null)[], first = 1) => {
    const lists = { authors: [], genres: [], tags: [], contentWarnings: [] };
    const work = { id, title: id, language: "es", kind: "novel", readingProfile: "flow" as const, ...lists };
    db.insert(works)
      .values({ ...work, status: "ongoing", synopsis: "", createdAt: new Date() })
      .run();
    titles.forEach((title, index) => {
      const place = { number: String(index + first), sort: index + first };
      const empty = { sourceMedia: {}, warnings: [], revision: 1, words: 0, initial: true };
      db.insert(chapters)
        .values({ id: `${id}-${index}`, workId: id, title, ...place, ...empty, createdAt: new Date() })
        .run();
    });
  };
  const placesOf = (id: string) =>
    db.select().from(chapters).where(eq(chapters.workId, id)).orderBy(asc(chapters.sort)).all();
  const numbersOf = (id: string) => placesOf(id).map(({ number }) => number);

  const broken = ["Portada", "Capítulo 1", "Capítulo 2: La sal", "Capítulo 3", "Capítulo 2: Otra vez"];
  add("broken", broken);
  add("in-order", ["Capítulo 1", "Capítulo 2", "Interludio", "Capítulo 3"]);
  add("half", ["Portada", "Capítulo 1", "Capítulo 7"]);
  add("tens", ["Portada", "Capítulo 10", "Capítulo 20"]);
  add("untitled", [null, null]);
  add("from-zero", ["Prólogo", "Capítulo 1", "Capítulo 2"], 0);
  add("linked", broken);
  db.insert(linkedFolders).values({ workId: "linked", path: "x", available: true, warnings: [] }).run();

  sqlite.exec(migration);
  expect(placesOf("broken").map(({ number, sort, title }) => [number, sort, title])).toEqual(
    broken.map((title, index) => [String(index), index, title]),
  );
  expect(numbersOf("in-order")).toEqual(["1", "2", "3", "4"]);
  expect(numbersOf("half")).toEqual(["1", "2", "3"]);
  expect(numbersOf("tens")).toEqual(["1", "2", "3"]);
  expect(numbersOf("untitled")).toEqual(["1", "2"]);
  expect(numbersOf("from-zero")).toEqual(["0", "1", "2"]);
  expect(numbersOf("linked")).toEqual(["1", "2", "3", "4", "5"]);
  sqlite.close();
});
