import type { Notice } from "@app/api-contract";
import { resources } from "@app/i18n";
import { expect, test } from "vitest";
import { type NoticeTexts, noticeOf } from "../src/notices.ts";

const texts: NoticeTexts = resources.es.translation.notices;
const said = (notice: Notice) => noticeOf(notice, texts, "es");
const work = { workId: "w", title: "La sal", chapterId: "c3", number: "3" };

test("one new chapter is opened directly", () => {
  expect(said({ type: "chapters", chapters: 1, works: 1, first: [work] })).toEqual({
    ...{ title: "La sal", body: "Capítulo 3 disponible" },
    ...{ tag: "chapters", url: "/read/c3" },
  });
});

test("several of the same work lead to its page, and of several works to the updates", () => {
  expect(said({ type: "chapters", chapters: 4, works: 1, first: [work] })).toMatchObject({
    ...{ title: "La sal", body: "4 capítulos nuevos", url: "/works/w" },
  });
  const first = [work, { ...work, title: "Orsa" }];
  expect(said({ type: "chapters", chapters: 5, works: 2, first })).toMatchObject({
    ...{ title: "5 capítulos nuevos", body: "La sal y Orsa", url: "/updates" },
  });
  expect(said({ type: "chapters", chapters: 9, works: 4, first })).toMatchObject({
    body: "La sal, Orsa y 2 obras más",
  });
});

test("a reminder goes on with what was being read", () => {
  expect(said({ type: "reminder", reading: work })).toMatchObject({
    ...{ body: "Sigue con «La sal», capítulo 3.", url: "/read/c3" },
  });
  expect(said({ type: "reminder", reading: null })).toMatchObject({ url: "/library" });
});

test("the others say what they are about", () => {
  expect(said({ type: "import", importId: "i", name: "libro.epub" })).toMatchObject({
    ...{ body: "Revisa libro.epub.", url: "/create/import/i" },
  });
  expect(said({ type: "import", importId: "i", name: "" }).body).toBe("Revisa los archivos que enviaste.");
  expect(said({ type: "download", workId: "w", title: "La sal" })).toMatchObject({
    ...{ body: "La sal", url: "/works/w" },
  });
  expect(said({ type: "welcome" }).url).toBe("/settings/notices");
});

test("a title with braces is left as it is", () => {
  const notice = said({ type: "reminder", reading: { ...work, title: "{{number}}" } });
  expect(notice.body).toBe("Sigue con «{{number}}», capítulo 3.");
});
