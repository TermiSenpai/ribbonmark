import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { SOURCE_LANGUAGE, type Texts, translatedPercent } from "../../packages/i18n/src/languages.ts";
import { pseudoLanguages } from "../../packages/i18n/src/pseudo.ts";

const folder = fileURLToPath(new URL("../../packages/i18n/src/locales/", import.meta.url));
const read = (code: string): Texts => JSON.parse(readFileSync(`${folder}${code}.json`, "utf8"));

/** One for each file: a new language needs nothing else. */
export function readLocales() {
  const source = read(SOURCE_LANGUAGE);
  return readdirSync(folder)
    .filter((file) => file.endsWith(".json"))
    .map((file) => {
      const code = file.slice(0, -".json".length);
      const texts = read(code);
      return { code, texts, percent: translatedPercent(texts, source) };
    });
}

/** The file that the device reads to install the app. The one of the source language has the usual name. */
export const manifestName = (code: string) =>
  code === SOURCE_LANGUAGE ? "manifest.webmanifest" : `manifest-${code}.webmanifest`;

const NAME = "virtual:languages";
const ID = `\0${NAME}`;

/** The list of languages, each one with how its texts are asked for. */
export function translations(): Plugin {
  let withPseudo = false;
  return {
    name: "translations",
    configResolved({ command }) {
      withPseudo = command === "serve" || process.env.PSEUDO_LANGUAGES === "true";
    },
    resolveId: (id) => (id === NAME ? ID : undefined),
    load(id) {
      if (id !== ID) return;
      const quoted = (path: string) => JSON.stringify(path.replaceAll("\\", "/"));
      const real = readLocales().map(({ code, percent }) => {
        const file = quoted(`${folder}${code}.json`);
        return `{ code: "${code}", percent: ${percent}, manifest: "/${manifestName(code)}", load: () => import(${file}).then((texts) => texts.default) }`;
      });
      const invented = (withPseudo ? pseudoLanguages : []).map((code) => {
        const texts = `import(${quoted(`${folder}${SOURCE_LANGUAGE}.json`)})`;
        const pseudo = `import(${quoted(fileURLToPath(new URL("../../packages/i18n/src/pseudo.ts", import.meta.url)))})`;
        return `{ code: "${code}", percent: 100, manifest: "/${manifestName(SOURCE_LANGUAGE)}", load: () => Promise.all([${pseudo}, ${texts}]).then(([{ pseudoTexts }, texts]) => pseudoTexts(texts.default)) }`;
      });
      return `export const languages = [${[...real, ...invented].join(",\n")}];`;
    },
  };
}
