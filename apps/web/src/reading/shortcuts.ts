import { type Preferences, type ShortcutAction, shortcutActions } from "@app/api-contract";

export { shortcutActions };

export type Keys = Record<ShortcutAction, string>;
type TouchZones = NonNullable<Preferences["touchZones"]>;

/** Keys as the browser names them, in lower case. With one hand they are all on its side of the keyboard. */
const presets: Record<TouchZones, Keys> = {
  normal: {
    back: "arrowleft",
    forward: "arrowright",
    contents: "t",
    settings: "a",
    bookmark: "b",
    voice: "v",
    previousChapter: "[",
    nextChapter: "]",
    fullscreen: "f",
    animations: "p",
  },
  oneHand: {
    back: "a",
    forward: "d",
    contents: "q",
    settings: "e",
    bookmark: "w",
    voice: "v",
    previousChapter: "z",
    nextChapter: "x",
    fullscreen: "f",
    animations: "r",
  },
  leftHanded: {
    back: "j",
    forward: "l",
    contents: "o",
    settings: "u",
    bookmark: "i",
    voice: "h",
    previousChapter: "m",
    nextChapter: ".",
    fullscreen: "k",
    animations: "p",
  },
};

/** What is done with notes, and what moves around any page. */
const RESERVED = new Set([
  ...["escape", "tab", "enter", " ", "home", "end", "pageup", "pagedown", "arrowup", "arrowdown"],
  ...["n", "c", "delete", "backspace", "1", "2", "3", "4", "0", "+", "-"],
  ...["shift", "control", "alt", "altgraph", "meta", "capslock", "dead", "unidentified", "process"],
]);

export const keysOf = ({ touchZones = "normal", shortcuts }: Preferences): Keys => ({
  ...presets[touchZones],
  ...shortcuts,
});

/** What a key already does, if it cannot be used for something else. */
export function clashOf(keys: Keys, action: ShortcutAction, key: string): ShortcutAction | "reserved" | null {
  if (RESERVED.has(key)) return "reserved";
  return shortcutActions.find((other) => other !== action && keys[other] === key) ?? null;
}

const ARROWS: Record<string, string> = { arrowleft: "←", arrowright: "→" };
export const keyText = (key: string) => ARROWS[key] ?? key.toUpperCase();

/** Part of the screen at each side that turns the page. The rest is for the bars. */
const SIDE = 0.3;

/** What a tap asks for, by its place from left to right: the page of a side, the next one or the bars. */
export function sideOf(place: number, zones: TouchZones = "normal"): "left" | "right" | "forward" | null {
  if (place >= SIDE && place <= 1 - SIDE) return null;
  if (zones === "oneHand") return "forward";
  return place < SIDE === (zones === "normal") ? "left" : "right";
}
