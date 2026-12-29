import { languages } from "virtual:languages";
import { chooseLanguage, languagesBehind } from "@app/i18n";
import { rememberLanguage } from "@app/offline";
import { i18n } from "./i18n.ts";
import { isKnownDevice, savedLanguage, saveLanguage } from "./look.ts";

const NAMESPACE = "translation";
const codes = languages.map(({ code }) => code);

/** Speaks from the start as this device did, or as its browser asks. */
export const startLanguage = () =>
  speak(
    chooseLanguage(
      { saved: savedLanguage(), wanted: navigator.languages, isKnownDevice: isKnownDevice() },
      codes,
    ),
  );

/** The last one asked for: a slower one that comes later is not put on. */
let asked = "";

export async function speak(code: string) {
  if (!codes.includes(code)) return;
  asked = code;
  const needed = [code, ...languagesBehind(code, languages)];
  await Promise.all(
    languages
      .filter(({ code }) => needed.includes(code) && !i18n.hasResourceBundle(code, NAMESPACE))
      .map(async ({ code, load }) => i18n.addResourceBundle(code, NAMESPACE, await load())),
  );
  if (asked !== code) return;
  await i18n.changeLanguage(code);
  const { documentElement } = document;
  documentElement.lang = code;
  documentElement.dir = i18n.dir(code);
  const manifest = languages.find((language) => language.code === code)!.manifest;
  document.querySelector("link[rel=manifest]")?.setAttribute("href", manifest);
  saveLanguage(code);
  // The notices are written by the worker of the browser, which cannot read what the page keeps.
  if ("caches" in window) await rememberLanguage(window.caches, code).catch(() => {});
}

/** Each language by its own name, so that whoever does not understand this one finds theirs. */
export const languageChoices = () =>
  languages.map(({ code, percent }) => {
    const name = new Intl.DisplayNames(code, { type: "language" }).of(code) ?? code;
    const title = name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
    return { value: code, label: percent === 100 ? title : `${title} (${percent} %)` };
  });
