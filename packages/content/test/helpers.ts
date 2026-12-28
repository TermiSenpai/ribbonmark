import type { Block, ContentDocument } from "../src/index.ts";

export const p = (id: string, text: string): Block => ({
  id,
  type: "paragraph",
  content: [{ type: "text", text }],
});

export const doc = (...blocks: Block[]): ContentDocument => ({ version: 1, blocks, footnotes: [] });

/** Predictable ids, so that a new block is easy to tell from an inherited one. */
export const counter = (prefix = "new") => {
  let n = 0;
  return () => `${prefix}${++n}`;
};
