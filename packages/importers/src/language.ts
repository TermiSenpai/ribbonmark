/** Small words that are frequent in one language and rare in the others. */
const common: Record<string, string> = {
  es: "y el la los las se lo una que con por para pero como más su sus del al muy cuando había era",
  en: "the and of to was that with for his her they had were you not this have from",
  fr: "le les une des et que dans pour avec était elle ne pas qui sur vous je mais son",
  pt: "os uma que com não para mais como mas ao ele ela era seu sua dos das você muito",
  it: "il gli una che di non per con era più come ma sono della nel alla lui lei anche",
  de: "der die das und nicht ein eine ist zu mit sich auf war er sie ich den dem von",
  ca: "els les una que amb per però més com del al era seu seva molt quan havia i no",
};
const sets = Object.entries(common).map(([language, words]) => ({
  language,
  words: new Set(words.split(" ")),
}));

/** The language of a text that does not say it, or undefined when it is not clear. */
export function guessLanguage(text: string): string | undefined {
  const found =
    text
      .slice(0, 20_000)
      .toLowerCase()
      .match(/\p{L}+/gu) ?? [];
  const scores = sets
    .map(({ language, words }) => ({ language, hits: found.filter((word) => words.has(word)).length }))
    .sort((a, b) => b.hits - a.hits);
  const [best, second] = scores;
  return best && best.hits >= 4 && best.hits > (second?.hits ?? 0) * 1.15 ? best.language : undefined;
}
