import { expect, test } from "vitest";
import { takeMedia } from "../src/page-media.ts";

test("takes the media out of a text, each one once and with its whole address", () => {
  const html = `<p>Mar &amp; sal</p><img src="a.png" srcset="big.png 2x" alt="Un faro"><img src="/b.png">
    <picture><source srcset="c.avif"><img src="https://x.example/a.png"></picture>
    <video src="v.mp4" poster="a.png"></video><img src="data:image/png;base64,AAAA"><img src="javascript:x">`;
  const { html: left, media } = takeMedia(html, "https://poems.example.org/one/");
  expect(media).toEqual([
    "https://poems.example.org/one/a.png",
    "https://poems.example.org/b.png",
    "https://x.example/a.png",
    "https://poems.example.org/one/v.mp4",
  ]);
  expect(left).toContain('<p>Mar &amp; sal</p><img src="media:0" alt="Un faro"><img src="media:1">');
  expect(left).toContain('<video src="media:3" poster="media:0">');
  expect(left).toContain('src="data:image/png;base64,AAAA"');
  expect(left).not.toMatch(/srcset|javascript/);
});

test("tells the heading that opens the text", () => {
  expect(takeMedia("<div><h2> La <i>sal</i></h2><p>A</p></div>").heading).toBe("La sal");
  expect(takeMedia("<p>A</p><h2>La sal</h2>").heading).toBeNull();
});

test("without a place to start from, only the whole addresses are known", () => {
  expect(takeMedia('<img src="a.png"><img src="https://x.example/a.png">').media).toEqual([
    "https://x.example/a.png",
  ]);
});
