import type { Preferences } from "@app/api-contract";

/** Marks of the page: each one is a `data-` attribute that the styles know. */
export type Look = { marks: Record<string, string>; scale: number };

const KEY = "look";

export function lookOf(preferences: Preferences, device: { contrast: boolean }): Look {
  const { colorMode, coverSize, lessMotion, hidesSensitiveCovers, interfaceSize = 100 } = preferences;
  const { highContrast = device.contrast, dyslexiaFont, largeTargets } = preferences;
  return {
    marks: {
      ...(colorMode && colorMode !== "auto" && { mode: colorMode }),
      ...(coverSize && coverSize !== "medium" && { covers: coverSize }),
      ...(lessMotion && { motion: "less" }),
      ...(hidesSensitiveCovers === false && { veil: "off" }),
      ...(highContrast && { contrast: "more" }),
      ...(dyslexiaFont && { letters: "dyslexia" }),
      ...(largeTargets && { targets: "large" }),
    },
    scale: interfaceSize / 100,
  };
}

/** Every page fits in this width, and in none smaller. */
const NARROWEST = 320;

/** Bigger letters on a phone are a narrower phone: past this, pages would have to be moved sideways. */
export const scaleThatFits = (scale: number, width: number) =>
  Math.min(scale, Math.max(1, width / NARROWEST));

let chosenScale = 1;

function applyScale() {
  const { style } = document.documentElement;
  const scale = scaleThatFits(chosenScale, window.innerWidth);
  if (scale === 1) style.removeProperty("--ui-scale");
  else style.setProperty("--ui-scale", String(scale));
}

/** Keeps the size of the interface right when the window changes. Returns how to stop. */
export function followWidth() {
  window.addEventListener("resize", applyScale);
  return () => window.removeEventListener("resize", applyScale);
}

const MARKS = ["mode", "covers", "motion", "veil", "contrast", "letters", "targets"];

/** Puts the look on the page and keeps it on the device, so that the next time it is there from the start. */
export function applyLook(preferences: Preferences) {
  const { marks, scale } = lookOf(preferences, {
    contrast: window.matchMedia("(prefers-contrast: more)").matches,
  });
  const { dataset } = document.documentElement;
  for (const name of MARKS) {
    if (marks[name] === undefined) delete dataset[name];
    else dataset[name] = marks[name];
  }
  chosenScale = scale;
  applyScale();
  try {
    localStorage.setItem(KEY, JSON.stringify({ marks, scale, startsAt: preferences.startsAt }));
  } catch {
    // Without storage it is put on a moment after the page is drawn.
  }
}

type StartsAt = Preferences["startsAt"];

/** Where to go when the app is opened, if it is not where it says. */
export function startOf(startsAt: StartsAt, path: string, navigation: string) {
  if (path !== "/" || navigation !== "navigate") return null;
  if (startsAt === "library") return "/library";
  return startsAt === "reading" ? "/continue" : null;
}

/** What was chosen the last time, before the server has said anything. */
export function savedStart(): StartsAt {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}").startsAt;
  } catch {
    return undefined;
  }
}
