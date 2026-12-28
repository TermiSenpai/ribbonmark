// @vitest-environment jsdom
import { act } from "react";
import { expect, test, vi } from "vitest";
import type { Sound } from "../src/index.ts";
import { image, media, paragraph, pretendBrowser, render } from "./render.tsx";

const gif = media("g", image("luz", { animated: true, width: 40, height: 20 }));
const audio = (id: string, alt: string) => media(id, { kind: "audio", src: id, alt });

test("an animation moves only while it is on screen, and a tap stops it", async () => {
  const { look } = pretendBrowser();
  const { host, click } = await render([gif]);
  const source = () => host.querySelector("img")!.getAttribute("src");
  expect(source()).toBe("/a/luz/still");
  await look(host.querySelector("img")!.closest("button")!, true);
  expect(source()).toBe("/a/luz");
  await click("FREEZE");
  expect(source()).toBe("/a/luz/still");
  await click("MOVE");
  expect(source()).toBe("/a/luz");
  await look(host.querySelector("img")!.closest("button")!, false);
  expect(source()).toBe("/a/luz/still");
});

test("with reduced motion an animation waits to be asked", async () => {
  const { look } = pretendBrowser({ reducedMotion: true });
  const { host, click } = await render([gif]);
  await look(host.querySelector("img")!.closest("button")!, true);
  expect(host.querySelector("img")!.getAttribute("src")).toBe("/a/luz/still");
  await click("MOVE");
  expect(host.querySelector("img")!.getAttribute("src")).toBe("/a/luz");
});

test("every animation stops and starts again at once", async () => {
  const { look } = pretendBrowser();
  const { host, click, update } = await render([gif]);
  await look(host.querySelector("img")!.closest("button")!, true);
  await update({ animationsPaused: true });
  expect(host.querySelector("img")!.getAttribute("src")).toBe("/a/luz/still");
  await click("MOVE");
  expect(host.querySelector("img")!.getAttribute("src")).toBe("/a/luz");
  await update({ animationsPaused: false });
  expect(host.querySelector("img")!.getAttribute("src")).toBe("/a/luz");
  await click("FREEZE");
  await update({ animationsPaused: true });
  await update({ animationsPaused: false });
  expect(host.querySelector("img")!.getAttribute("src")).toBe("/a/luz");
});

test("only one thing sounds at a time, and the last sound can be controlled from outside", async () => {
  pretendBrowser();
  const onSound = vi.fn<(sound: Sound | null) => void>();
  const { host } = await render([audio("a", "Viento"), audio("b", "Mar")], [], { onSound });
  const [first, second] = [...host.querySelectorAll("audio")] as [HTMLAudioElement, HTMLAudioElement];
  const play = [...host.querySelectorAll("button")].filter((button) =>
    button.getAttribute("aria-label")?.startsWith("PLAY"),
  );
  await act(() => play[0]!.click());
  expect(onSound).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Viento", playing: true }));
  await act(() => play[1]!.click());
  expect([first.paused, second.paused]).toEqual([true, false]);
  expect(onSound).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Mar", playing: true }));
  await act(() => onSound.mock.lastCall![0]!.toggle());
  expect(second.paused).toBe(true);
  expect(onSound).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Mar", playing: false }));
  await act(() => second.dispatchEvent(new Event("ended")));
  expect(onSound).toHaveBeenLastCalledWith(null);
});

test("a video keeps its shape, uses its still and stops when it is left behind", async () => {
  const { look } = pretendBrowser();
  const { host, click, button } = await render([
    media("v", {
      kind: "video",
      src: "olas",
      alt: "Olas",
      poster: "p",
      captions: "c",
      width: 40,
      height: 30,
    }),
  ]);
  const video = host.querySelector("video")!;
  expect([video.getAttribute("poster"), video.controls]).toEqual(["/a/p", false]);
  expect(video.querySelector("track")!.getAttribute("src")).toBe("/a/c");
  expect(button("CAPTIONS")).toBeDefined();
  await look(video, true);
  await click("PLAY");
  expect(video.paused).toBe(false);
  await look(video, false);
  expect(video.paused).toBe(true);
});

test("a video without captions does not offer them", async () => {
  pretendBrowser();
  const { button } = await render([media("v", { kind: "video", src: "olas", alt: "Olas" })]);
  expect(button("CAPTIONS")).toBeUndefined();
});

test("the time of a sound can be read and moved with the keyboard", async () => {
  pretendBrowser();
  const { host } = await render([audio("a", "Viento")]);
  const sound = host.querySelector("audio")!;
  Object.defineProperty(sound, "duration", { value: 270 });
  await act(() => sound.dispatchEvent(new Event("durationchange")));
  expect(host.textContent).toContain("0:00 / 4:30");
  const range = host.querySelector("input")!;
  await act(() => range.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
  expect(sound.currentTime).toBe(5);
});

test("a sound the browser cannot play can be downloaded", async () => {
  pretendBrowser();
  const { host, button } = await render([audio("a", "Viento")]);
  await act(() => host.querySelector("audio")!.dispatchEvent(new Event("error")));
  expect(host.textContent).toContain("FAILED");
  expect(button("DOWNLOAD")!.getAttribute("href")).toBe("/a/a");
  expect(button("RETRY")).toBeDefined();
});

test("the viewer goes through the pictures already reached and closes where it was opened", async () => {
  pretendBrowser();
  const { host, click, button } = await render([
    media("1", image("a", { caption: "La sal", credit: "de Inés" })),
    media("2", image("b")),
    {
      id: "s",
      type: "callout",
      kind: "spoiler",
      blocks: [media("3", image("secret"))],
    },
    media("4", image("later")),
  ]);
  const later = host.querySelector('img[src="/a/later"]')!.closest("button")!;
  later.getBoundingClientRect = () => ({ top: 5000 }) as DOMRect;
  await click("OPEN: A");
  const dialog = host.querySelector("dialog")!;
  const shown = () => dialog.querySelector("[data-stage] img")!.getAttribute("src");
  expect(shown()).toBe("/a/a");
  expect(dialog.textContent).toContain("La sal");
  expect(dialog.textContent).toContain("1 OF 2");
  await act(() => dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
  expect(shown()).toBe("/a/b");
  await click("CLOSE");
  expect(host.querySelector("dialog")).toBeNull();
  expect(document.activeElement).toBe(button("OPEN: A"));
});

test("a finished chapter shows every picture that is not a spoiler", async () => {
  pretendBrowser();
  const { host, click } = await render([media("1", image("a")), media("4", image("later"))], [], {
    finished: true,
  });
  host.querySelector('img[src="/a/later"]')!.closest("button")!.getBoundingClientRect = () =>
    ({ top: 5000 }) as DOMRect;
  await click("OPEN: A");
  expect(host.querySelector("dialog")!.textContent).toContain("1 OF 2");
});

test("a gallery shows three pictures, and the viewer has them all", async () => {
  pretendBrowser();
  const { host, click } = await render([
    { id: "g", type: "gallery", items: ["a", "b", "c", "d", "e"].map((src) => image(src)) },
  ]);
  expect(host.querySelectorAll("img")).toHaveLength(3);
  expect(host.textContent).toContain("+2");
  await click("MORE 2");
  const dialog = host.querySelector("dialog")!;
  expect(dialog.textContent).toContain("3 OF 5");
  expect(dialog.querySelector("[data-stage] img")!.getAttribute("src")).toBe("/a/c");
});

test("a picture marked as a spoiler is covered until it is asked for", async () => {
  pretendBrowser();
  const { host } = await render([media("1", image("a", { spoiler: true })), paragraph("p", "Fin")]);
  expect(host.querySelector("img")!.closest("details")!.open).toBe(false);
});

test("a wide picture says so to the page", async () => {
  pretendBrowser();
  const { host } = await render([media("1", image("a", { placement: "plate" }))]);
  expect(host.querySelector('[data-block-id="1"]')!.getAttribute("data-placement")).toBe("plate");
});

const clip = media("v", { kind: "video", src: "olas", alt: "Olas", captions: "c" });

test("a video that starts by itself does it without sound, and not again once it was stopped", async () => {
  const { look } = pretendBrowser();
  const { host, click } = await render([clip], [], { choices: { autoplaysVideos: true } });
  const video = host.querySelector("video")!;
  expect(video.paused).toBe(true);
  await look(video, true);
  expect([video.paused, video.muted]).toEqual([false, true]);
  await look(video, false);
  expect(video.paused).toBe(true);
  await look(video, true);
  expect(video.paused).toBe(false);
  await click("PAUSE");
  await look(video, false);
  await look(video, true);
  expect(video.paused).toBe(true);
});

test("a video does not start by itself for who asked for less motion", async () => {
  const { look } = pretendBrowser({ reducedMotion: true });
  const calm = await render([clip], [], { choices: { autoplaysVideos: true } });
  await look(calm.host.querySelector("video")!, true);
  expect(calm.host.querySelector("video")!.paused).toBe(true);
});

test("with little data a video waits to be asked", async () => {
  const { look } = pretendBrowser();
  const { host } = await render([clip], [], { choices: { autoplaysVideos: true, savesData: true } });
  const video = host.querySelector("video")!;
  await look(video, true);
  expect([video.paused, video.preload]).toEqual([true, "none"]);
});

test("subtitles are there from the start for who asked for them", async () => {
  pretendBrowser();
  const tracks = [{ mode: "disabled" }];
  vi.spyOn(HTMLMediaElement.prototype, "textTracks", "get").mockReturnValue(
    tracks as unknown as TextTrackList,
  );
  const { button, click } = await render([clip], [], { choices: { showsSubtitles: true } });
  expect([tracks[0]!.mode, button("CAPTIONS")!.getAttribute("aria-pressed")]).toEqual(["showing", "true"]);
  await click("CAPTIONS");
  expect(tracks[0]!.mode).toBe("hidden");
});

test("an animation that never moves by itself is a picture like the others", async () => {
  pretendBrowser();
  const { host, click } = await render([gif], [], {
    animationsPaused: true,
    choices: { opensAnimations: true },
  });
  await click("OPEN: LUZ");
  expect(host.querySelector("dialog")!.open).toBe(true);
});

test("the pictures can come from a lighter address", async () => {
  pretendBrowser();
  const { host, click } = await render([media("1", image("a"))], [], {
    pictureUrl: (src) => `/light/${src}`,
  });
  expect(host.querySelector("img")!.getAttribute("src")).toBe("/light/a");
  // Whoever opens one wants to see it well.
  await click("OPEN: A");
  expect(host.querySelector("[data-stage] img")!.getAttribute("src")).toBe("/a/a");
});
