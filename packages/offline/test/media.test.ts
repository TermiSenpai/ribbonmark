import { expect, test } from "vitest";
import { isMedia, partOf, standInsOf } from "../src/media.ts";

test("knows the addresses of media", () => {
  expect(isMedia("/api/assets/a1")).toBe(true);
  expect(isMedia("/api/assets/a1/size/640")).toBe(true);
  expect(isMedia("/api/works")).toBe(false);
  expect(isMedia("/assets/index.js")).toBe(false);
});

test("a picture that is not on the device is replaced by the closest one of the same file", () => {
  expect(standInsOf("/api/assets/a1/size/640")).toEqual([
    "/api/assets/a1/size/1280",
    "/api/assets/a1",
    "/api/assets/a1/size/320",
    "/api/assets/a1/size/160",
  ]);
  expect(standInsOf("/api/assets/a1")).toEqual([
    "/api/assets/a1/size/1280",
    "/api/assets/a1/size/640",
    "/api/assets/a1/size/320",
    "/api/assets/a1/size/160",
  ]);
  // The first frame of an animation is any of its small versions, but never the one that moves.
  expect(standInsOf("/api/assets/a1/still")).toEqual([
    "/api/assets/a1/size/1280",
    "/api/assets/a1/size/640",
    "/api/assets/a1/size/320",
    "/api/assets/a1/size/160",
  ]);
  expect(standInsOf("/api/assets/a1/slice/3")).toEqual([]);
});

const film = () =>
  new Response(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), { headers: { "content-type": "video/mp4" } });
const bytesOf = async (response: Response) => [...new Uint8Array(await response.arrayBuffer())];

test("gives part of a video that is on the device", async () => {
  const part = await partOf(film(), "bytes=2-4");
  expect(part.status).toBe(206);
  expect(part.headers.get("content-range")).toBe("bytes 2-4/10");
  expect(part.headers.get("content-length")).toBe("3");
  expect(part.headers.get("content-type")).toBe("video/mp4");
  expect(await bytesOf(part)).toEqual([2, 3, 4]);
});

test("understands the ways of asking for a part", async () => {
  expect(await bytesOf(await partOf(film(), "bytes=7-"))).toEqual([7, 8, 9]);
  expect(await bytesOf(await partOf(film(), "bytes=-2"))).toEqual([8, 9]);
  expect(await bytesOf(await partOf(film(), "bytes=5-100"))).toEqual([5, 6, 7, 8, 9]);
});

test("a part that does not exist is refused, and what is not understood gives it whole", async () => {
  const none = await partOf(film(), "bytes=10-");
  expect(none.status).toBe(416);
  expect(none.headers.get("content-range")).toBe("bytes */10");
  expect((await partOf(film(), "bytes=1-2,4-5")).status).toBe(200);
  expect((await partOf(film(), null)).status).toBe(200);
});
