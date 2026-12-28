import { MAX_FILE_BYTES, MAX_PICTURE_BYTES } from "@app/api-contract";

/** The limit a file goes over, or null. Knowing it before sending saves a long wait. */
export function checkSize({ type, size }: Pick<File, "type" | "size">): number | null {
  const limit = type.startsWith("image/") ? MAX_PICTURE_BYTES : MAX_FILE_BYTES;
  return size > limit ? limit : null;
}
