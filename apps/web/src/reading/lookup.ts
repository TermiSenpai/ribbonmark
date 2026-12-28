const PLACE = "{text}";
/** Longer addresses are refused by many sites. In letters, that may take several bytes each. */
const MAX_LETTERS = 500;

/** An address of the web where the text goes after the name of the site. */
export function isLookupAddress(address: string): boolean {
  if (/\s/.test(address) || !/^https?:\/\/[^/?#{]+[/?#].*\{text\}/i.test(address)) return false;
  return URL.canParse(address.replace(PLACE, "x"));
}

export const lookupUrl = (address: string, text: string) =>
  address.replace(PLACE, () => encodeURIComponent([...text.trim()].slice(0, MAX_LETTERS).join("")));

/** Apart from the app: the other site does not know where it was opened from. */
export function openLookup(address: string, text: string) {
  window.open(lookupUrl(address, text), "_blank", "noopener,noreferrer");
}
