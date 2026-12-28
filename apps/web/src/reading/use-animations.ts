import type { Preferences } from "@app/api-contract";
import { sizedUrl } from "@app/api-contract";
import type { MediaChoices } from "@app/reader";
import { useCallback, useMemo, useState } from "react";

const DEVICE_KEY = "reader-animations-paused";

/** What was asked for in a chapter, on this device. Null if nothing was. */
function read(): boolean | null {
  try {
    const kept = localStorage.getItem(DEVICE_KEY);
    return kept === null ? null : kept === "true";
  } catch {
    return null;
  }
}

/** Goes back to what the settings say. */
export function forgetPausedAnimations() {
  try {
    localStorage.removeItem(DEVICE_KEY);
  } catch {
    // There was nothing kept.
  }
}

/** Whether every animation is still: as it was left in the last chapter or, if not, as the settings say. */
export function useAnimationsPaused(preferences: Preferences) {
  const [own, setOwn] = useState(read);
  const change = useCallback((value: boolean) => {
    setOwn(value);
    try {
      localStorage.setItem(DEVICE_KEY, String(value));
    } catch {
      // It lasts until the page is closed.
    }
  }, []);
  const { animations = "always" } = preferences;
  return [own ?? (animations !== "always" || savesData(preferences)), change] as const;
}

type Connection = { type?: string };

/** The choice is about mobile data. Few browsers tell which connection is in use: the others always save. */
function savesData({ savesData: isWanted = false }: Preferences) {
  const { connection } = navigator as Navigator & { connection?: Connection };
  return isWanted && connection?.type !== "wifi" && connection?.type !== "ethernet";
}

/** Letters in a page of a comic need more detail than a picture between paragraphs. */
const LIGHT = { comic: 1280, text: 640 } as const;

/** What the settings say about the media of a chapter. */
export function useMediaChoices(preferences: Preferences, kind: keyof typeof LIGHT) {
  const { animations, autoplaysVideos, showsSubtitles } = preferences;
  const isSaving = savesData(preferences);
  const choices = useMemo(
    (): MediaChoices => ({
      opensAnimations: animations === "still",
      autoplaysVideos,
      showsSubtitles,
      savesData: isSaving,
    }),
    [animations, autoplaysVideos, showsSubtitles, isSaving],
  );
  const pictureUrl = useMemo(
    () => (isSaving ? (src: string) => sizedUrl(src, LIGHT[kind]) : undefined),
    [isSaving, kind],
  );
  return { choices, pictureUrl };
}
