import { useSyncExternalStore } from "react";
import type { ChapterEditor, Island, Target } from "./chapter-editor.ts";

/** Draws again with every change in the text or in the place of the cursor. */
export function useEditorState(editor: ChapterEditor) {
  return useSyncExternalStore(editor.subscribe, editor.getState);
}

export function useIslands(editor: ChapterEditor): readonly Island[] {
  return useSyncExternalStore(editor.subscribe, editor.islands);
}

/** What the cursor is on, if it has details to change. */
export function useTarget(editor: ChapterEditor): Target | null {
  useEditorState(editor);
  return editor.target();
}
