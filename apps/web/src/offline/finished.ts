import type { Download } from "./downloads.ts";

/** The works that were being downloaded and are ready now. */
export function finishedSince<T extends Pick<Download, "workId" | "state">>(
  before: readonly T[],
  now: readonly T[],
): T[] {
  const inCourse = new Set(before.flatMap(({ workId, state }) => (state === "ready" ? [] : [workId])));
  return now.filter(({ workId, state }) => state === "ready" && inCourse.has(workId));
}
