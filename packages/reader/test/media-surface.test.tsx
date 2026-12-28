// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import { MediaSurface, MediaView, PictureViewer } from "../src/index.ts";
import { labels, pretendBrowser } from "./render.tsx";

const picture = (src: string) => ({ kind: "image" as const, src, alt: src });

test("the media of a work are played and enlarged outside a chapter, one sound at a time", async () => {
  pretendBrowser();
  const onClose = vi.fn();
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  onTestFinished(async () => {
    await act(() => root.unmount());
    host.remove();
  });
  await act(() =>
    root.render(
      <MediaSurface labels={labels} assetUrl={(src) => `/a/${src}`} stillUrl={(src) => `/a/${src}/still`}>
        <MediaView media={{ kind: "audio", src: "wind", alt: "Viento" }} />
        <MediaView media={{ kind: "audio", src: "sea", alt: "Mar" }} />
        <PictureViewer
          title="Orsa"
          pictures={[picture("map"), picture("light")]}
          start={1}
          onClose={onClose}
        />
      </MediaSurface>,
    ),
  );
  expect(host.querySelector("[data-stage] img")!.getAttribute("src")).toBe("/a/light");
  const [first, second] = [...host.querySelectorAll("audio")] as [HTMLAudioElement, HTMLAudioElement];
  const pause = vi.spyOn(first, "pause");
  await act(() => second.dispatchEvent(new Event("play", { bubbles: true })));
  expect(pause).toHaveBeenCalled();
  await act(() => host.querySelector<HTMLElement>("[aria-label=CLOSE]")!.click());
  expect(onClose).toHaveBeenCalledOnce();
});
