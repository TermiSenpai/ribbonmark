import { type Annotation, ApiError } from "@app/api-contract";
import { spanish } from "@app/i18n/testing";
import { expect, test, vi } from "vitest";
import { filterNotes, type NoteFilter } from "../src/connectors/notes.ts";
import { notesToJson, notesToMarkdown } from "../src/connectors/notes-export.ts";
import { NoteStore, newId } from "../src/reading/notes.ts";
import { memoryStorage } from "./helpers.ts";

const note = (id: string, more: Partial<Annotation> = {}): Annotation => ({
  id,
  chapterId: "c1",
  kind: "highlight",
  color: "yellow",
  note: "",
  anchor: {
    contentRevision: 1,
    start: { blockId: "b", offset: 0 },
    end: { blockId: "b", offset: 5 },
    quote: "El mar",
    before: "",
    after: "",
    progress: 0.5,
  },
  createdAt: "2026-01-01T10:00:00.000Z",
  updatedAt: "2026-01-01T10:00:00.000Z",
  located: true,
  workId: "w1",
  workTitle: "La sal",
  chapterNumber: "1",
  chapterTitle: "El faro",
  chapterAvailable: true,
  ...more,
});
const offline = () => Promise.reject(new ApiError("network"));

test("without connection, notes are kept, shown and sent later", async () => {
  const api = {
    saveAnnotation: vi.fn(offline as () => Promise<void>),
    deleteAnnotation: vi.fn(offline as () => Promise<void>),
  };
  const storage = memoryStorage();
  const store = new NoteStore(storage, api);
  expect(await store.save(note("a", { note: "nueva" }))).toBe(false);
  await store.save(note("b"));
  await store.remove("c");
  expect(store.merge([note("a"), note("c")]).map(({ id, note }) => [id, note])).toEqual([
    ["a", "nueva"],
    ["b", ""],
  ]);

  // The page was closed and opened again.
  const reopened = new NoteStore(storage, api);
  expect(reopened.merge([])).toHaveLength(2);
  api.saveAnnotation.mockResolvedValue();
  api.deleteAnnotation.mockResolvedValue();
  await reopened.sendPending();
  expect(api.saveAnnotation).toHaveBeenLastCalledWith("b", expect.objectContaining({ color: "yellow" }), {
    keepalive: false,
  });
  expect(api.deleteAnnotation).toHaveBeenLastCalledWith("c", { at: expect.any(String) });
  expect(reopened.merge([])).toEqual([]);
});

test("a change made while another is being sent is not forgotten", async () => {
  let finish = () => {};
  const api = {
    saveAnnotation: vi.fn(() => new Promise<void>((resolve) => (finish = resolve))),
    deleteAnnotation: async () => {},
  };
  const store = new NoteStore(memoryStorage(), api);
  const first = store.save(note("a", { note: "1" }));
  const finishFirst = finish;
  void store.save(note("a", { note: "2" }));
  finishFirst();
  await first;
  expect(store.merge([note("a", { note: "1" })])[0]?.note).toBe("2");
});

test("the server is told which versions of the note were seen here", async () => {
  const saveAnnotation = vi.fn(offline as () => Promise<void>);
  const store = new NoteStore(memoryStorage(), { saveAnnotation, deleteAnnotation: async () => {} });
  const knows = () => (saveAnnotation.mock.lastCall as unknown as [string, { knows: string[] }])[1].knows;
  const [first, second, third] = ["10", "11", "12"].map((hour) => `2026-01-01T${hour}:00:00.000Z`) as [
    string,
    string,
    string,
  ];
  await store.save(note("a", { updatedAt: second }), { over: first });
  expect(knows()).toEqual([first]);
  await store.save(note("a", { updatedAt: third }), { over: second });
  expect(knows()).toEqual([first, second]);
});

test("the versions of a note are sent one after another", async () => {
  const finish: (() => void)[] = [];
  const saveAnnotation = vi.fn(() => new Promise<void>((resolve) => finish.push(resolve)));
  const store = new NoteStore(memoryStorage(), { saveAnnotation, deleteAnnotation: async () => {} });
  void store.save(note("a", { note: "1" }));
  const second = store.save(note("a", { note: "2" }));
  void store.save(note("b"));
  expect(saveAnnotation).toHaveBeenCalledTimes(2);
  finish[0]!();
  await vi.waitFor(() => expect(saveAnnotation).toHaveBeenCalledTimes(3));
  finish[2]!();
  expect(await second).toBe(true);
  expect(store.merge([]).map(({ id }) => id)).toEqual(["b"]);
});

test("a note deleted before the app had dates for it is still deleted", async () => {
  const storage = memoryStorage();
  storage.setItem("note:a", "null");
  const deleteAnnotation = vi.fn(async () => {});
  const store = new NoteStore(storage, { saveAnnotation: async () => {}, deleteAnnotation });
  expect(store.merge([note("a")])).toEqual([]);
  await store.sendPending();
  expect(deleteAnnotation).toHaveBeenCalledTimes(1);
});

test("a note the server can never accept does not block the others", async () => {
  const saveAnnotation = vi.fn(async (id: string) => {
    if (id === "a") throw new ApiError("notFound");
  });
  const store = new NoteStore(memoryStorage(), { saveAnnotation, deleteAnnotation: async () => {} });
  await store.save(note("a"));
  await store.save(note("b"));
  await store.sendPending();
  expect(store.merge([]).map(({ id }) => id)).toEqual(["a"]);
});

test("notes are exported to Markdown by work and chapter", () => {
  const { t } = spanish();
  const list = [
    note("a", { note: "Repite *mucho*." }),
    note("b", { kind: "bookmark", color: null }),
    note("c", {
      chapterId: "c2",
      chapterNumber: "2",
      chapterTitle: null,
      located: false,
      color: "pink",
      anchor: { ...note("c").anchor, quote: "Uno.\nDos." },
    }),
    note("d", { workId: "w2", workTitle: "Otra" }),
  ];
  expect(notesToMarkdown(list, t)).toBe(`# La sal

## 1. El faro

> El mar

Repite \\*mucho\\*.

- Marcador: «El mar»

## Capítulo 2

> Uno.
>
> Dos.

(Sin ubicar)

# Otra

## 1. El faro

> El mar
`);
});

test("the JSON export has everything needed to read it back", () => {
  const { notes, version } = JSON.parse(notesToJson([note("a")], new Date("2026-02-01T00:00:00Z")));
  expect(version).toBe(1);
  expect(notes).toEqual([
    {
      work: "La sal",
      chapter: { number: "1", title: "El faro" },
      kind: "highlight",
      color: "yellow",
      quote: "El mar",
      note: "",
      located: true,
      createdAt: "2026-01-01T10:00:00.000Z",
      updatedAt: "2026-01-01T10:00:00.000Z",
    },
  ]);
});

test("filters combine, and the order can be the one of the text", () => {
  const list = [
    note("a", { note: "x", color: "blue", createdAt: "2026-01-01T10:00:00.000Z" }),
    note("b", { workId: "w2", color: "blue", createdAt: "2026-01-03T10:00:00.000Z" }),
    note("c", { kind: "bookmark", color: null, createdAt: "2026-01-02T10:00:00.000Z" }),
  ];
  const ids = (filter: Partial<NoteFilter>) =>
    filterNotes(list, { kind: "all", color: null, workId: null, order: "recent", ...filter }).map(
      ({ id }) => id,
    );
  expect(ids({})).toEqual(["b", "c", "a"]);
  expect(ids({ order: "reading" })).toEqual(["a", "b", "c"]);
  expect(ids({ color: "blue" })).toEqual(["b", "a"]);
  expect(ids({ color: "blue", workId: "w1" })).toEqual(["a"]);
  expect(ids({ kind: "bookmarks" })).toEqual(["c"]);
  expect(ids({ kind: "withNote" })).toEqual(["a"]);
});

test("new ids are valid where the browser cannot give them", () => {
  expect(newId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(newId()).not.toBe(newId());
});
