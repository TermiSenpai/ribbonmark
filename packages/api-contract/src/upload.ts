import { ApiError } from "./error.ts";
import { errorSchema, type UploadedAsset, uploadedFileSchema } from "./schemas.ts";

export type UploadOptions = {
  signal?: AbortSignal;
  /** 0..1 */
  onProgress?: (progress: number) => void;
};

/** Sends a picture, video, audio or subtitles to a work. */
export async function uploadAsset(
  workId: string,
  file: Blob,
  options?: UploadOptions,
): Promise<UploadedAsset> {
  const done = uploadedFileSchema.safeParse(
    await send(`/works/${encodeURIComponent(workId)}/assets`, file, options),
  );
  if (!done.success) throw new ApiError("server.unexpected");
  return done.data;
}

/** Sends one of the files of an import. `name` has its folders. */
export async function uploadImportFile(importId: string, name: string, file: Blob, options?: UploadOptions) {
  await send(
    `/imports/${encodeURIComponent(importId)}/files?name=${encodeURIComponent(name)}`,
    file,
    options,
  );
}

/** Sends the picture that will be the cover of what is being imported. */
export async function uploadImportCover(importId: string, file: File, options?: UploadOptions) {
  const query = `name=${encodeURIComponent(file.name)}&cover=true`;
  await send(`/imports/${encodeURIComponent(importId)}/files?${query}`, file, options);
}

/** `fetch` does not tell how much of a file has been sent, and a video takes its time. */
function send(path: string, file: Blob, { signal, onProgress }: UploadOptions = {}) {
  return new Promise<unknown>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const abort = () => request.abort();
    const fail = (error: Error) => {
      signal?.removeEventListener("abort", abort);
      reject(error);
    };
    request.open("POST", `/api${path}`);
    request.setRequestHeader("content-type", "application/octet-stream");
    request.responseType = "json";
    request.upload.onprogress = ({ loaded, total }) => onProgress?.(total === 0 ? 1 : loaded / total);
    request.onerror = () => fail(new ApiError("network"));
    request.onabort = () => fail(signal?.reason instanceof Error ? signal.reason : new ApiError("network"));
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        signal?.removeEventListener("abort", abort);
        return resolve(request.response);
      }
      const refused = errorSchema.safeParse(request.response);
      fail(new ApiError(refused.success ? refused.data.error : "server.unexpected"));
    };
    if (signal?.aborted) return fail(signal.reason);
    signal?.addEventListener("abort", abort);
    request.send(file);
  });
}
