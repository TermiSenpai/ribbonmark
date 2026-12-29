import { createInstance, type TFunction } from "i18next";
import type es from "./locales/es.json";

export {
  chooseLanguage,
  type Language,
  languagesBehind,
  SOURCE_LANGUAGE,
  type Texts,
  translatedPercent,
} from "./languages.ts";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
    resources: { translation: typeof es };
  }
}

type Plugin = Parameters<ReturnType<typeof createInstance>["use"]>[0];

/** It speaks when it is given the texts of a language. */
export function createI18n(...plugins: Plugin[]) {
  const i18n = createInstance();
  for (const plugin of plugins) i18n.use(plugin);
  void i18n.init({
    lng: "es",
    fallbackLng: ["en", "es"],
    resources: {},
    initAsync: false,
    interpolation: { escapeValue: false },
  });
  return i18n;
}

const UNITS = [
  ["year", 365 * 86400],
  ["month", 30 * 86400],
  ["week", 7 * 86400],
  ["day", 86400],
  ["hour", 3600],
  ["minute", 60],
] as const;

export function formatTimeAgo(date: Date, language: string, t: TFunction, now = new Date()): string {
  const seconds = (now.getTime() - date.getTime()) / 1000;
  const unit = UNITS.find(([, size]) => seconds >= size);
  if (!unit) return t("time.now");
  // The names of hours and minutes are cut short, as in reading times; "la semana pasada" is not.
  const style = unit[1] < 86400 ? "short" : "long";
  return new Intl.RelativeTimeFormat(language, { numeric: "auto", style }).format(
    -Math.floor(seconds / unit[1]),
    unit[0],
  );
}

export function formatReadingTime(minutes: number, t: TFunction): string {
  const total = Math.max(1, Math.round(minutes));
  const hours = Math.floor(total / 60);
  if (hours === 0) return t("time.minutes", { count: total });
  return total % 60 === 0
    ? t("time.hours", { count: hours })
    : t("time.hoursMinutes", { hours, minutes: total % 60 });
}
