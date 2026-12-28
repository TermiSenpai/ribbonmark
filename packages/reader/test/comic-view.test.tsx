// @vitest-environment jsdom
import { beforeEach, expect, test } from "vitest";
import type { ComicLook, StripLook } from "../src/index.ts";
import { image, labels, media, paragraph, pretendBrowser, render } from "./render.tsx";

beforeEach(() => {
  pretendBrowser();
});

const pages: ComicLook = { kind: "pages", columns: 1, coverAlone: true, fit: "screen", trim: false };
const strip: StripLook = { kind: "strip", width: 700, gap: 0 };
const page = { width: 800, height: 1200 };
const four = ["a", "b", "c", "d"].map((id) => media(id, image(id, page)));

const screens = (host: HTMLElement) =>
  [...host.querySelectorAll("[data-screen]")].map((screen) =>
    [...screen.querySelectorAll<HTMLElement>("[data-page]")].map(({ dataset }) => dataset.blockId ?? "words"),
  );

test("each picture takes a page, or two pages go together after the cover", async () => {
  const { host, update } = await render(four, [], { comic: pages });
  expect(screens(host)).toEqual([["a"], ["b"], ["c"], ["d"]]);
  await update({ comic: { ...pages, columns: 2 } });
  expect(screens(host)).toEqual([["a"], ["b", "c"], ["d"]]);
});

test("the text between two pages has its own, with the title only for who does not see", async () => {
  const { host } = await render([four[0]!, paragraph("p", "Al andén."), four[1]!], [], { comic: pages });
  expect(host.querySelectorAll("[data-screen]")[1]!.textContent).toBe("Al andén.");
  expect(host.querySelector("h1")!.textContent).toBe("Uno");
});

test("a page without a description says its number", async () => {
  const { host } = await render([media("a", image("a", { alt: "" })), four[1]!], [], { comic: pages });
  expect([...host.querySelectorAll("img")].map(({ alt }) => alt)).toEqual([labels.page(1), "B"]);
});

test("a page that tells too much waits to be asked for", async () => {
  const hidden = media("b", image("b", { ...page, spoiler: true }));
  const { host } = await render([four[0]!, hidden, four[2]!], [], { comic: pages });
  expect(host.querySelectorAll("[data-screen]")[1]!.querySelector("details:not([open])")).not.toBeNull();
});

test("a strip puts one picture after another, and the very tall ones in slices", async () => {
  const tall = media("t", image("t", { width: 800, height: 5000 }));
  const { host } = await render([four[0]!, tall, paragraph("p", "Fin.")], [], {
    comic: strip,
    slices: { height: 2000, url: (src, index) => `/a/${src}/slice/${index}` },
  });
  const sources = [...host.querySelectorAll("img")].map((picture) => picture.getAttribute("src"));
  expect(sources).toEqual(["/a/a", "/a/t/slice/0", "/a/t/slice/1", "/a/t/slice/2"]);
  const block = host.querySelector('[data-block-id="t"]')!;
  expect(block.querySelectorAll("img")).toHaveLength(3);
  // Only the first one describes it.
  expect([...block.querySelectorAll("img")].map(({ alt }) => alt)).toEqual(["T", "", ""]);
  expect(host.textContent).toContain("Fin.");
});
