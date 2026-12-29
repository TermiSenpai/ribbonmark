# Writing an extension

*[En castellano](../es/extensions.md)*

An extension teaches Ribbonmark to find works in another place: a server of yours, a public library, a site that offers its own works. It finds them and says where they are. The app does the rest: it downloads them, shows them to whoever is adding them, and keeps them as any other import.

Write one only for works that you have the right to read there. This project does not include, link to or recommend extensions for unauthorized sources, nor code that gets around DRM, paywalls or systems against bots.

## The first one

1. Copy [extensions/template.js](../../extensions/template.js) and [extensions/extension.d.ts](../../extensions/extension.d.ts) to a folder of yours. The second one is only for your editor: with it, it knows what there is and warns about mistakes.
2. Change the `id`, the `name` and the poems.
3. In the app, "Administration" → "Extensions" → the menu beside "Add a repository" → "Install from a file". Turn it on.
4. "Create" → "Search a catalog" shows it.

To try a change, install the file again. Nothing has to be restarted.

## What it is

One `.js` file, of up to 1 MB, that exports a `manifest` and some functions. It cannot import anything: if it uses a library, the library has to be inside the same file.

```js
export const manifest = {
  id: "org.example.library",
  name: "Example library",
  version: "1.0.0",
  api: 1,
  description: "Its novels, that are free to read.",
  hosts: ["library.example.org"],
};
```

| Field | What it is |
| --- | --- |
| `id` | Two or more words in lower case with dots between them. It is the same in every version, and it tells which one is being updated |
| `version` | Three numbers. A repository offers an update when it is higher |
| `api` | The version of this contract: `1` |
| `hosts` | Where it can go. `*.example.org` is everything under it. No addresses of a network, like `192.168.1.5` |
| `settings` | What whoever administers has to write, explained below |
| `language` | The language of its name, its description and its settings. English, if it is not said |
| `translations` | The same texts in other languages, explained below |

## Functions

They can be `async`. Each one receives what it is asked and the values of the settings. If something is wrong, let it throw: the app says that the extension failed.

| Function | Receives | Gives |
| --- | --- | --- |
| `browse` | `{ path, next }` | A page. `path` is the `id` of a section, or null for the first page |
| `search` | `{ text, next }` | A page |
| `getWork` | `{ work }` | What is known of a work |
| `listChapters` | `{ work }` | `[{ id, title }]`, in the order in which they are read |
| `getChapter` | `{ work, chapter }` | `{ html, baseUrl }`, or `{ pages }` with the addresses of its pictures |
| `getAccess` | `{ url }` | `{ headers, auth }` that go with a file or a picture, if the place asks for them |

`getWork` is always needed, and at least one of `browse` and `search`. `listChapters` and `getChapter` go together.

**A page** is `{ sections, works, next }`, and all of it is optional. A section is `{ id, title, text }`. A work is `{ id, title, authors, cover, text }`. When `next` is not empty, the app offers to see more and calls again with it.

**The `id`s are yours**: anything of up to 2000 characters, like an address. The app only gives them back. The one of a chapter has to stay the same, because new chapters are the ones with an `id` that has not been seen.

**A work comes in one of two ways.** With `files: [{ url, name, size }]`, one of them is imported; the ending of `name` says what it is. Without files, its chapters are. Only those can be followed, so that new chapters arrive by themselves. `getWork` can also give `synopsis`, `language`, `kind`, `status` and `tags`; [extension.d.ts](../../extensions/extension.d.ts) has their values.

**A chapter** gives its `html` as it is. The app cleans it, takes the title from its heading and downloads its pictures, videos and sounds. `baseUrl` is what their addresses start from.

## What it has

JavaScript, and:

| | |
| --- | --- |
| `fetch(url, { method, headers, body, auth })` | Like the one of a browser, with `status`, `ok`, `url`, `headers`, `text()` and `json()`. The methods are `GET`, `HEAD`, `POST` and `PROPFIND` |
| `parseHtml(text)`, `parseXml(text)` | A tree of `{ name, attributes, children }`. In XML, `dc:title` is `title` |
| `find(node, name)` | All the elements with that name, however deep |
| `textOf(node)` | Its text, with single spaces |
| `resolveUrl(address, base)` | The complete address of a link, or nothing if it makes no sense |

```js
export async function browse() {
  const page = await fetch("https://library.example.org/novels");
  if (!page.ok) throw new Error(`HTTP ${page.status}`);
  const works = find(parseHtml(await page.text()), "article").map((article) => {
    const [link] = find(article, "a");
    const [picture] = find(article, "img");
    return {
      id: resolveUrl(link.attributes.href, page.url),
      title: textOf(link),
      cover: picture && resolveUrl(picture.attributes.src, page.url),
    };
  });
  return { works };
}
```

It does not have the page, timers, `Intl`, `import`, files, or any memory between two calls. It cannot see the library, the notes or what anybody reads.

## Settings

```js
settings: [
  { type: "address", key: "address", label: "Address of the server", required: true },
  { type: "text", key: "user", label: "User" },
  { type: "password", key: "password", label: "Password" },
  { type: "switch", key: "finished", label: "Only finished works" },
  { type: "choice", key: "order", label: "Order", options: [{ value: "new", label: "Newest first" }] },
]
```

Each one can have a `help`. With an `address`, the extension can go to what is written in it, also inside the home network: it is the only way in there. While a `required` one is empty, the extension is not used. Passwords are kept in the database of the app and in its copies, so ask for one made for the app if the place allows it.

## Languages

Each person sees the extension in the language that they chose for the app, if it is there. Otherwise, in English, or as it was written.

```js
language: "en",
translations: {
  es: {
    name: "Biblioteca de ejemplo",
    description: "Sus novelas, que se leen gratis.",
    settings: { order: { label: "Orden", options: { new: "Lo último primero" } } },
  },
},
```

## Limits

| | |
| --- | --- |
| Time | 60 seconds for each call, and 5 of them working |
| Memory | 64 MB |
| Requests | 100 for each call. After a burst of 40 to the same place, 5 per second |
| Redirections | 5, and each one has to be allowed too |

Requests carry the name of the app and keep no cookies. An extension cannot pretend to be a browser.

## A repository

It is a JSON file in any web server, that lists extensions. Whoever administers adds its address, and the app looks once a day for new versions. A version that asks for more places says so before it is installed.

```json
{
  "name": "Example",
  "extensions": [
    {
      "id": "org.example.library",
      "name": "Example library",
      "version": "1.0.0",
      "description": "Its novels, that are free to read.",
      "hosts": ["library.example.org"],
      "url": "library.js",
      "sha256": "…"
    }
  ]
}
```

`id` and `version` have to be the ones of the manifest. `url` starts from the address of the list. `sha256` is the one of the file, so that nobody changes it on the way: `sha256sum library.js`, or `Get-FileHash library.js` in PowerShell, in lower case.
