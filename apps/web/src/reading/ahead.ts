import type { Chapter } from "@app/api-contract";

const PREFIX = "ahead:";

/**
 * Where another device got to, further on than this chapter, if it has not been said yet. The place of each
 * chapter is the last one: this is only to offer the other one.
 */
export function otherPlace(
  { workId, position, ahead }: Pick<Chapter, "workId" | "position" | "ahead">,
  { storage, isOwn }: { storage: Storage; isOwn: (chapterId: string, readAt: string) => boolean },
): Chapter["ahead"] {
  // A finished chapter is opened to read it again.
  if (!ahead || position?.finished || isOwn(ahead.chapterId, ahead.readAt)) return null;
  return storage.getItem(PREFIX + workId) === ahead.chapterId ? null : ahead;
}

/** It is asked once, whatever is answered. */
export function rememberAnswer(storage: Storage, workId: string, chapterId: string) {
  try {
    storage.setItem(PREFIX + workId, chapterId);
  } catch {
    // It will be asked again.
  }
}
