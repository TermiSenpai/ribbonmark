import type { Texts } from "./languages.ts";

/** Invented languages, to see before anybody translates what is cut and what has no translation. */
export const pseudoLanguages = ["en-XA", "ar-XB"];

const ACCENTS: Record<string, string> = Object.fromEntries(
  [..."aceinosuyACEINOSU"].map((letter, index) => [letter, [..."åçéîñøšûýÅÇÉÎÑØŠÛ"][index]!]),
);

/** With accents, between brackets and longer, as German or Finnish are. */
export const pseudoTexts = <T extends Texts>(texts: T): T =>
  Object.fromEntries(
    Object.entries(texts).map(([name, text]) => [
      name,
      typeof text === "string" ? pseudoText(text) : pseudoTexts(text),
    ]),
  ) as T;

function pseudoText(text: string) {
  // The values stay as they are.
  const parts = text.split(/(\{\{?\w+\}?\})/);
  const said = parts.map((part, index) =>
    index % 2 ? part : part.replace(/[a-zA-Z]/g, (letter) => ACCENTS[letter] ?? letter),
  );
  const letters = parts.filter((_, index) => index % 2 === 0).join("").length;
  const more = "lorem ipsum dolor sit amet consectetur ".repeat(4).slice(0, Math.ceil(letters * 0.4) + 1);
  return `[${said.join("")} ${more.trim()}]`;
}
