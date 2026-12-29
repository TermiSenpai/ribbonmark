import { createI18n } from "./index.ts";
import es from "./locales/es.json" with { type: "json" };

/** For tests: the app in Spanish, with its texts there from the start. */
export function spanish() {
  const i18n = createI18n();
  i18n.addResourceBundle("es", "translation", es);
  return i18n;
}
export const spanishTexts = es;
