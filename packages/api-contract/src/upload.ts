import { ApiError } from "./error.ts";
import { errorSchema, type UploadedAsset, uploadedFileSchema } from "./schemas.ts";

export type UploadOptions = {
  signal?: AbortSignal;
  /** 0..1 */
  onProgress?: (progress: number) => void;
};

/**
 * Sends a picture, video, audio or subtitles to a work.
 * `fetch` does not tell how much of a file has been sent, and a video takes its time.
 */
export function uploadAsset(workId: string, file: Blob, { signal, onProgress }: UploadOptions = {}) {
  return new Promise<UploadedAsset>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const abort = () => request.abort();
    const fail = (error: Error) => {
      signal?.removeEventListener("abort", abort);
      reject(error);
    };
    request.open("POST", `/api/works/${encodeURIComponent(workId)}/assets`);
    request.setRequestHeader("content-type", "application/octet-stream");
    request.responseType = "json";
    request.upload.onprogress = ({ loaded, total }) => onProgress?.(total === 0 ? 1 : loaded / total);
    request.onerror = () => fail(new ApiError("network"));
    request.onabort = () => fail(signal?.reason instanceof Error ? signal.reason : new ApiError("network"));
    request.onload = () => {
      const done = uploadedFileSchema.safeParse(request.response);
      if (request.status === 200 && done.success) {
        signal?.removeEventListener("abort", abort);
        return resolve(done.data);
      }
      const refused = errorSchema.safeParse(request.response);
      fail(new ApiError(refused.success ? refused.data.error : "server.unexpected"));
    };
    if (signal?.aborted) return fail(signal.reason);
    signal?.addEventListener("abort", abort);
    request.send(file);
  });
}
