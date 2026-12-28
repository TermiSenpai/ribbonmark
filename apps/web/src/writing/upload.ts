import { ApiError } from "@app/api-contract";
import { uploadAsset } from "@app/api-contract/upload";
import type { Upload } from "@app/editor";
import { checkSize } from "./file-limits.ts";

/** Sends a file to a work. The server knows what it is; how a video looks is only known here. */
export function uploadTo(workId: string): Upload {
  return async (file, options) => {
    if (checkSize(file) !== null) throw new ApiError("file.tooLarge");
    const [asset, look] = await Promise.all([
      uploadAsset(workId, file, options),
      file.type.startsWith("video/") ? lookAt(file) : null,
    ]);
    const { kind, src } = asset;
    if (kind === "image") {
      const { width, height, animated } = asset;
      return { kind, src, ...(width && height ? { width, height } : {}), ...(animated ? { animated } : {}) };
    }
    if (kind !== "video" || !look) return { kind, src };
    // Some recordings are only sound, although their file says video.
    if (look.width === 0) return { kind: "audio", src };
    const { width, height, frame } = look;
    const poster = frame && (await uploadAsset(workId, frame).catch(() => null));
    return { kind, src, width, height, ...(poster ? { poster: poster.src } : {}) };
  };
}

const LOOK_MS = 15_000;
/** Many videos begin in black. */
const FRAME_AT_SECONDS = 1;

type Look = { width: number; height: number; frame: Blob | null };

/** Size of a video and one of its first frames. Null if this browser cannot open it. */
async function lookAt(file: File): Promise<Look | null> {
  const video = document.createElement("video");
  const url = URL.createObjectURL(file);
  const signal = AbortSignal.timeout(LOOK_MS);
  const next = (event: string) =>
    new Promise<void>((resolve, reject) => {
      video.addEventListener(event, () => resolve(), { once: true });
      video.addEventListener("error", reject, { once: true });
      signal.addEventListener("abort", reject, { once: true });
    });
  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = url;
    await next("loadedmetadata");
    const { videoWidth: width, videoHeight: height, duration } = video;
    if (width === 0) return { width, height, frame: null };
    const seeked = next("seeked");
    video.currentTime = Math.min(FRAME_AT_SECONDS, (duration || 0) / 4);
    const frame = await seeked.then(
      () => draw(video, width, height),
      () => null,
    );
    return { width, height, frame };
  } catch {
    return null;
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

function draw(video: HTMLVideoElement, width: number, height: number): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")?.drawImage(video, 0, 0, width, height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
}
