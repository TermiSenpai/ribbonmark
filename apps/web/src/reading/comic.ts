import { type ContentDocument, isPictorial, type ReadingDirection, type ReadingProfile } from "@app/content";
import type { ComicLook, StripLook } from "@app/reader";
import type { EffectiveSettings } from "./settings.ts";

export type ComicLayout = { direction: ReadingDirection; look: ComicLook | StripLook };

/** How a chapter of pictures is shown, or null if it is read as a text. */
export function comicLayout(
  document: ContentDocument,
  work: { readingProfile: ReadingProfile; readingDirection: ReadingDirection },
  settings: EffectiveSettings,
  /** Whether two pages can be seen well side by side. */
  fitsTwo: boolean,
): ComicLayout | null {
  const profile = document.readingProfile ?? work.readingProfile;
  if (profile === "flow" || !isPictorial(document)) return null;
  const { pageView, coverAlone, fit, trim, stripWidth: width, stripGap: gap } = settings;
  if (profile === "strip") return { direction: "ltr", look: { kind: "strip", width, gap } };
  const columns = pageView === "two" || (pageView === "auto" && fitsTwo) ? 2 : 1;
  return {
    direction: settings.direction ?? work.readingDirection,
    look: { kind: "pages", columns, coverAlone, fit, trim },
  };
}
