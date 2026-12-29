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

type Screen = { width: number; screenWidth: number; screenHeight: number };

/** The interface is drawn for screens up to this one. A bigger one shows the same, bigger. */
const DESIGNED = { long: 1920, short: 1080 };
/** A window has always the room of a small computer: every column fits in it. */
const ROOM = 1440;
/** Sixteenths, so that the letter has whole pixels. */
const STEP = 1 / 16;

/** How much bigger everything is on a big screen, in a window of that width. */
export function scaleOfScreen({ width, screenWidth, screenHeight }: Screen) {
  const long = Math.max(screenWidth, screenHeight) / DESIGNED.long;
  const short = Math.min(screenWidth, screenHeight) / DESIGNED.short;
  return Math.max(1, Math.floor(Math.min(long, short, width / ROOM) / STEP) * STEP);
}

let chosenScale = 1;

function applyScale() {
  const { style } = document.documentElement;
  const width = window.innerWidth;
  const { width: screenWidth, height: screenHeight } = window.screen;
  const scales = {
    "--ui-scale": scaleThatFits(chosenScale, width),
    "--screen-scale": scaleOfScreen({ width, screenWidth, screenHeight }),
  };
  for (const [name, scale] of Object.entries(scales)) {
    if (scale === 1) style.removeProperty(name);
    else style.setProperty(name, String(scale));
  }
}

/** Keeps the size of the interface right when the window changes. Returns how to stop. */
export function followWidth() {
  window.addEventListener("resize", applyScale);
  return () => window.removeEventListener("resize", applyScale);
}

/** The bar of the browser goes with the chosen mode, or with the device. */
function colorBar(mode: string | undefined) {
  for (const meta of document.querySelectorAll<HTMLMetaElement>("meta[name=theme-color]")) {
    const { of } = meta.dataset;
    if (mode === undefined) meta.media = `(prefers-color-scheme: ${of})`;
    else meta.media = mode === of ? "all" : "not all";
  }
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
  colorBar(marks.mode);
  chosenScale = scale;
  applyScale();
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...saved(), marks, scale, startsAt: preferences.startsAt }));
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

type Saved = Partial<Look> & { startsAt?: StartsAt; language?: string };

/** What was chosen the last time, before the server has said anything. */
function saved(): Saved {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
}
export const savedStart = (): StartsAt => saved().startsAt;
export const savedLanguage = () => saved().language;
/** Somebody has already used the app here. */
export const isKnownDevice = () => saved().marks !== undefined;

export function saveLanguage(language: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...saved(), language }));
  } catch {
    // Without storage it is asked to the browser every time.
  }
}
