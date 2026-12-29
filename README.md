# Ribbonmark

A self-hosted web app for reading novels with images, GIFs, video and audio, from a single chapter to a long series.

It is in early development. Today it reads novels, comics, manga and vertical strips, by scrolling or page by page; takes works from folders on your computer; remembers the exact line or page where you stopped, plays their media, keeps your highlights, notes and bookmarks, finds works and sentences in a library of thousands, picks up changes to the files while you read, has an editor to write your own works with pictures, video and sound, and imports and exports them. It also reads aloud with the voices of your device, and keeps a private record of what you read. Extensions find works in other places, and other reading apps can use it as their catalog. It can be installed, and works that you download are read without connection. Each person has an account of their own, and whoever administers it decides who sees each library. Until you allow it, it only answers to the computer it runs on.

## Run it

You need Node 24.11 or later and pnpm 11.

1. Install the dependencies: `pnpm install`
2. Run `pnpm read` and open <http://localhost:4300>. On Windows you can double-click `read.cmd`.
3. Make your account. If you already have works in a folder, choose it there.
4. In "Crear", write a work, import files or add another folder.

Folders can also be set in `LINKED_FOLDERS`, in a `.env` file. [.env.example](.env.example) explains it.

`pnpm read:update` builds the current code and replaces the version you read in. If it is open, the new one starts the next time you open it. Your progress is kept in `.data/reading`.

## Other devices and people

"Administración" → "Otros dispositivos" lets the devices of your home network in, and says the address to open in them. It only uses the private addresses of the computer. What is sent over that network is not encrypted, so use it only where you trust the network. To install the app on a phone and download works, it needs [a secure address](#a-secure-address).

"Administración" → "Usuarios" makes a link for each person that you invite. They choose their name and password with it. A role says what they can do: administer, edit, read, or read only what suits their age. What each person reads, notes and chooses is theirs, and nobody else sees it in the app.

Whoever forgets their password needs a new link, from "Usuarios". Let a second person administer too: nobody else can give one to the only person who does.

## With Docker

There is a [Dockerfile](Dockerfile) for x86-64 and ARM64, and a [compose.yaml](compose.yaml). The image itself has not been built and tried yet.

```sh
LIBRARY=/path/to/your/works docker compose up -d
docker compose logs app      # the code that the first account asks for
```

Then open <http://localhost:4300>. Your works are in `/library`, which the app only reads. The database, the media and the copies are in the `data` volume, that has to be on a disk of that same computer.

To read from outside your home, see [A secure address](#a-secure-address).

## A secure address

Browsers only let an app be installed, keep works to read without connection and receive notices if its address is secure (`https://`). In the computer that runs Ribbonmark, `http://localhost:4300` already counts as secure. Any other device needs one of these two ways. With both, write `TRUST_PROXY=true` in `.env` and open the app again, so that it knows who is asking and over what. Set it only while a proxy of yours is in front: without one, anybody could pretend to be someone else.

"Otros dispositivos" can stay closed: the proxy is on the same computer. Make the first account before you begin.

**Only your devices, with [Tailscale](https://tailscale.com/docs/features/tailscale-serve).** It needs no domain and opens nothing in your router. Install it on the computer and on each device, with the same account. On the computer:

```sh
tailscale serve --bg 4300
```

The first time, it asks you to allow HTTPS certificates for your network. Then it says the address, like `https://computer.your-network.ts.net`. The name of the computer is written in a public register of certificates, so choose one that says nothing about you.

**Anybody with an account, with your own domain and [Caddy](https://caddyserver.com/docs/automatic-https).** The domain has to point to your home, and your router has to send ports 80 and 443 to the computer. With this `Caddyfile`, Caddy gets the certificate and renews it by itself:

```text
read.example.com

reverse_proxy 127.0.0.1:4300
```

Everybody on the internet can reach the page where you sign in, so use long passwords and keep the app up to date. With another proxy, make it send `X-Forwarded-For`, `X-Forwarded-Proto` and `X-Forwarded-Host`.

## Without connection

"Descargar", in the page of a work, keeps it on that device, whole or by chapters. "Descargas" says what there is and frees space. What you read, note and choose without connection waits on the device and reaches the server when it is back. If you read further on another device, the reader asks before it takes you there.

On iPhone and iPad, install the app first: in Safari, Share and then "Añadir a pantalla de inicio". Otherwise the system can delete what was downloaded.

"Ajustes" → "Avisos" turns on notices in each device: new chapters, finished downloads, imports with problems and a reading reminder. They go encrypted through the notice service of your browser (Google, Mozilla, Apple or Microsoft). Until somebody turns them on, nothing is sent.

## Import and export

"Crear" → "Importar archivos" takes EPUB, PDF, CBZ, DOCX, Markdown, TXT and HTML files, pictures, ZIP files with them, or a whole folder. Before anything enters the library you can join, divide, rename or leave out chapters and correct the data. If the work is already there, you can replace it and keep your progress and notes.

The pages of a PDF are kept as pictures, with their text to search in it. Pictures on their own are the pages of a comic, with a chapter for each folder; `ComicInfo.xml` is read if there is one.

The menu of a work exports it as EPUB 3, as CBZ if it is made of pictures, as a folder in the format below, or as a complete copy to import in another Ribbonmark. Books with DRM are not supported.

## Catalogs and extensions

"Crear" → "Buscar en un catálogo" finds works in another server, in your own cloud or in a public library, and brings them through the same review as a file. Works that are published by chapters can be followed: the new ones are added by themselves.

Catalogs come from extensions, that are off until somebody turns them on in "Administración" → "Extensiones". Three are included: OPDS catalogs, WebDAV folders (Nextcloud, a NAS) and a sample with public domain poems. Others can be added from a file or from a repository. An extension is code written by somebody else, so each one runs shut in: it only reaches the addresses that it declares and the ones that you write, never your library, your files or the rest of your home network. Even so, install only the ones that you know, and use them with works that you have the right to read.

[Writing an extension](docs/extensions.md) explains how to make one.

## From other reading apps

"Ajustes" → "Cuenta y sesiones" → "Crear una clave" gives the address and the key to read your library in any app that knows OPDS, also in a reader with an electronic ink screen. The user is your name in Ribbonmark. Each app has its own key, that can be deleted without changing your password, and only sees what you see. What you read in them does not come back here.

## Your data

"Ajustes" → "Privacidad y datos" downloads your progress, notes, lists and settings in one file, and brings them into another Ribbonmark. Works are matched by title and authors, so add them there first. The history of what you read can be turned off or deleted there; your place in every work stays.

## Backups

Every day the app copies its database and media to `.data/reading/backups`. It keeps the last seven days and one copy for each of the four weeks before. "Administración" → "Copias de seguridad" changes the hour and how many are kept, downloads them and goes back to one. Set `BACKUP_DIR` in `.env` to keep them on another disk.

To go back to one without opening the app:

```sh
pnpm restore               # says which copies there are
pnpm restore 2026-12-20    # puts that one in place
```

What there was is not deleted: it is set aside in `.data/reading/backups`, in a folder called `before-restore` with the date.

The folders you link are not part of these copies, because the app only reads them.

## Folder format

```text
my-novel/
  work.yaml          title, author, synopsis, language, content warnings, series
  cover.jpg
  01-first-chapter.md
  media/
```

Chapters are Markdown, ordered by the number at the start of the file name. The first line, `# Title`, is the chapter title. Ribbonmark never writes to these folders.

`work.yaml` only needs a `title`. For comics, `kind` is `comic`, `manga` or `webtoon`; `readingProfile` is `paged` for pages or `strip` for a vertical strip, and `readingDirection: rtl` is the Japanese one. A chapter that is read in another way says it at the top of its file, before the title, between two `---` lines: `readingProfile: paged`. A work that belongs to a series takes `series` and `seriesNumber`; `year`, `ageRating` and `originalTitle` are also shown when present.

Beyond ordinary Markdown:

| To write | Use |
| --- | --- |
| A scene break | `***` |
| An image, GIF, video or sound | `![Description](media/file.ext "Caption")`; the extension decides which |
| The still and captions of a video | Files with its name: `storm.mp4`, `storm.jpg`, `storm.vtt` |
| A footnote | `text[^1]`, and `[^1]: The note` at the end |
| Who tells the chapter | `## POV: Name` as the first heading; it shows in the contents |
| A special block | `:::letter`, closed with `:::`. Also `system`, `chat`, `verse`, `spoiler`, `details`, `author-note` and `gallery` |
| A title for a block | `:::letter[Unsent letter]` |
| A larger picture | Put it inside `:::wide`, or `:::plate` for the full width of the page |

A picture can carry the text written inside of it, to be searched and read aloud: put it inside `:::media{text="What it says"}`.

In a `chat`, each line starts with the name in bold: `**Ana:** Are you there?`. With two speakers, each one gets a side.

## Develop

`pnpm dev` starts the development version on <http://localhost:4310>, where you come in with `admin` and `admin`, with its own data and some invented works to fill the library (`pnpm dev --no-samples` leaves them out). `pnpm check` runs every check. [CLAUDE.md](CLAUDE.md) describes the architecture and its rules.

## License

[MIT](LICENSE)
