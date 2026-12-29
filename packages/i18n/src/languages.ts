/** What a language says: texts by their name, in groups. */
export type Texts = { [name: string]: string | Texts };
export type Language = { code: string; percent: number };

/** Every text is written in this one first. */
export const SOURCE_LANGUAGE = "es";
/** For whoever speaks none of the others, and for what they have not translated yet. */
const COMMON_LANGUAGE = "en";

function* flat(texts: Texts, path = ""): Generator<[string, string]> {
  for (const [name, text] of Object.entries(texts)) {
    if (typeof text === "string") yield [path + name, text];
    else yield* flat(text, `${path}${name}.`);
  }
}

const PLURAL = /_(zero|one|two|few|many|other)$/;
const nameOf = (key: string) => key.replace(PLURAL, "");
const valuesOf = (text: string) => new Set(text.match(/\{\{\w+\}\}/g));

/** The texts of the source by their name, with the general form of each plural. */
function sourceOf(texts: Texts) {
  const all = new Map<string, { text: string; isPlural: boolean }>();
  for (const [key, text] of flat(texts)) all.set(nameOf(key), { text, isPlural: PLURAL.test(key) });
  return all;
}

/** Why a translation would show something wrong. What it lacks is not a problem: another language is behind. */
export function textProblems(texts: Texts, source: Texts, code: string): string[] {
  const known = sourceOf(source);
  const forms = new Set<string>(new Intl.PluralRules(code).resolvedOptions().pluralCategories);
  const written = new Map(flat(texts));
  const problems: string[] = [];
  for (const [key, text] of written) {
    const original = known.get(nameOf(key));
    const form = key.match(PLURAL)?.[1];
    if (!original || original.isPlural !== (form !== undefined)) {
      problems.push(`${key}: it is not in the source`);
      continue;
    }
    if (form !== undefined && !forms.has(form)) problems.push(`${key}: it is not a plural of this language`);
    if (text === "") continue;
    const [values, expected] = [valuesOf(text), valuesOf(original.text)];
    // "One work" says the number with a word.
    if (form !== undefined && form !== "other") expected.delete("{{count}}");
    for (const value of expected) if (!values.has(value)) problems.push(`${key}: ${value} is missing`);
    for (const value of values)
      if (!valuesOf(original.text).has(value)) problems.push(`${key}: ${value} is not in the source`);
  }
  for (const name of new Set([...written.keys()].filter((key) => PLURAL.test(key)).map(nameOf)))
    if (!written.has(`${name}_other`)) problems.push(`${name}_other: it is missing`);
  return problems;
}

export function translatedPercent(texts: Texts, source: Texts): number {
  const names = new Set([...flat(texts)].filter(([, text]) => text !== "").map(([key]) => nameOf(key)));
  const wanted = [...sourceOf(source).keys()];
  return Math.floor((wanted.filter((name) => names.has(name)).length / wanted.length) * 100);
}

/** The ones that answer for what a language does not say yet. */
export function languagesBehind(code: string, all: readonly Language[]): string[] {
  const percentOf = (wanted: string) => all.find((language) => language.code === wanted)?.percent ?? 0;
  if (code === SOURCE_LANGUAGE || percentOf(code) === 100) return [];
  return [COMMON_LANGUAGE, SOURCE_LANGUAGE].filter((behind) => behind !== code && percentOf(behind) > 0);
}

type Reasons = {
  /** Chosen before in this device. */
  saved: string | undefined;
  /** The ones of the browser, in order. */
  wanted: readonly string[];
  /** The app was used here before it had other languages. */
  isKnownDevice: boolean;
};

export function chooseLanguage({ saved, wanted, isKnownDevice }: Reasons, known: readonly string[]): string {
  if (saved !== undefined && known.includes(saved)) return saved;
  if (isKnownDevice) return SOURCE_LANGUAGE;
  const base = (code: string) => code.toLowerCase().split("-")[0]!;
  for (const code of wanted) {
    const exact = known.find((language) => language.toLowerCase() === code.toLowerCase());
    const near = exact ?? known.find((language) => base(language) === base(code));
    if (near) return near;
  }
  return known.includes(COMMON_LANGUAGE) ? COMMON_LANGUAGE : SOURCE_LANGUAGE;
}
