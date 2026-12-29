# Translating Ribbonmark

*[En castellano](../es/translating.md)*

You do not need to know how to program. The texts of the app are in one file for each language, in [packages/i18n/src/locales](../../packages/i18n/src/locales). Spanish (`es.json`) is written first, and English (`en.json`) is always complete, so translate from the one that you know better.

A translation can enter before it is finished. What it does not say yet is shown in English, and the app says how much is translated beside its name.

## Start or continue a language

1. Copy `en.json` with the code of your language: `fr.json`, `pt-BR.json`, `de.json`. If it is already there, continue it.
2. Change only what is between quotes on the right of each line. The names on the left say where the text is used: `library.empty` is what the library says when it has nothing.
3. Delete the lines that you have not translated, or leave them as `""`. A text left in English counts as translated.
4. Send a pull request. On GitHub, the pencil at the top of the file does it from the browser.

The new language appears in the app by itself. Nothing else has to be changed.

## Rules of the texts

- **Keep what is between `{{` and `}}` as it is.** The app puts a name or a number there. You can move it inside the sentence: `"{{count}} chapters of {{title}}"`.
- **Plurals have a line for each form**, with the ending `_one`, `_few`, `_many` or `_other`. Write the forms that your language has, and always `_other`. [This table](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html) says which ones. English has two, Spanish three, Japanese one and Polish four.
- **Buttons say what they do**, with a verb and few words: "Save changes", not "OK".
- **Errors say what happened and what to do.** They do not blame or apologize.
- **Only the first letter of a title is a capital**, unless your language asks for more.
- **Speak to one person, in a close and polite way.** Spanish uses "tú". If the form changes with gender, look for a sentence that does not need it.
- **Ribbonmark is not translated**, nor are EPUB, PDF, CBZ, Markdown or OPDS.

## Glossary

The same thing has the same name in the whole app.

| Spanish | English | What it is |
| --- | --- | --- |
| Obra | Work | Anything that is read: a novel, a story, a comic. A story of one chapter is also a work, so avoid "book" |
| Capítulo | Chapter | A part of a work that is opened and read |
| Volumen | Volume | A group of chapters of the same work, like the volumes of a manga |
| Serie | Series | Several works that go one after another |
| Tira vertical | Vertical strip | Pages one below another without a gap, as in a webtoon |
| Borrador | Draft | What is being written. Readers do not see it until it is published |
| Biblioteca | Library | A group of works, that some people can see and others cannot |
| Lista | List | Works that a person puts together for themselves |
| Resaltado | Highlight | Text marked with a colour |
| Marcador | Bookmark | A place that is kept to go back to |
| Copia de seguridad | Backup | The daily copy of all the data |
| Extensión | Extension | A program that finds works in another place |
| Catálogo | Catalog | The list of works that another place offers |

If your language has two good words for something, choose one and say it in the pull request, so that whoever comes after knows.

## See it in the app

This part needs [Node and pnpm](contributing.md#prepare-the-project).

- `pnpm dev` opens the app with invented works. Choose your language in "Settings" → "Appearance".
- `pnpm vitest run packages/i18n` says if a value is lost, if a name is wrong or if a plural is missing. It also runs on each pull request.
- In that version there are also two invented languages. `en-XA` has long texts, and shows what is cut or cannot be translated. `ar-XB` goes from right to left. If your language does not fit somewhere, tell us instead of cutting the sentence.

## The texts of extensions

Each extension has its own texts inside its file. [Writing an extension](extensions.md) explains it.

## The guides

They are in [docs/en](.) and [docs/es](../es), with the same files. Another language is another folder with those names. They cost more to keep up to date than the app, so start with the app.

## For maintainers: Weblate

[Weblate](https://weblate.org) lets people translate in the browser. It is not connected yet. To connect it, make a component with these values:

| Field | Value |
| --- | --- |
| File format | i18next JSON file v4 |
| File mask | `packages/i18n/src/locales/*.json` |
| Monolingual base language file | `packages/i18n/src/locales/es.json` |
| Template for new translations | Empty |
| Source language | Spanish |

The format has no place for a note beside each text. The name of the text has to say where it is used.
