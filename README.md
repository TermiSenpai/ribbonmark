<picture>
  <source media="(prefers-color-scheme: dark)" srcset="design/logo/wordmark-on-dark.svg">
  <img src="design/logo/wordmark-on-light.svg" alt="Ribbonmark" height="56">
</picture>

**English** | [Castellano](README.es.md)

# Your novels, comics and manga, on your own server

Ribbonmark is a web app for reading works with images, GIFs, video and audio, from a single chapter to a series of hundreds. It runs on your computer or your server, you read from any device, and it sends nothing about you to anybody.

[![Checks](https://github.com/TermiSenpai/ribbonmark/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/TermiSenpai/ribbonmark/actions/workflows/check.yml)

![The home page: the work that you are reading, how to continue the others, and your lists](docs/images/home.en.webp)

| Home | Library | Reader |
| :-: | :-: | :-: |
| <img src="docs/images/phone-home.en.webp" alt="The home page on a phone" width="230"> | <img src="docs/images/phone-library.en.webp" alt="The library on a phone, with its covers" width="230"> | <img src="docs/images/phone-reader.en.webp" alt="A chapter on a phone, with a picture between its paragraphs" width="230"> |

The works in the pictures are invented, and come with the development version.

## What it does

**Read**

- It keeps your place, to the line or the page, on every device.
- Novels, comics, manga, vertical strips and PDF, by scrolling or by pages.
- Pictures, galleries, video and sound inside the text, with letters, chats and other story blocks.
- Highlights, notes and bookmarks, that find their place again when the text changes.
- Reading aloud, light and dark modes, and settings for those who need another letter, more contrast or less movement.
- Without connection: install it, download works and go on reading.

**Keep your works**

- Watch a folder without touching it, or import EPUB, PDF, CBZ, DOCX, Markdown and more.
- Write in its editor, with drafts and history.
- Lists, series, filters and search inside the text, for one work or for thousands.
- Everything can be exported.

**Share it at home**

- Each person has an account, their progress and the libraries that they may see.
- Daily backups, that are restored from the app.
- Your library also opens in other reading apps, with OPDS.

It is in English and in Spanish, and [any other language](docs/en/translating.md) is a single file.

## Try it

With [Node 24.11 or later](https://nodejs.org) and Git:

```sh
git clone https://github.com/TermiSenpai/ribbonmark.git
cd ribbonmark
node scripts/read.ts
```

On Windows you can double-click `read.cmd` instead of the last line. The first time it prepares everything and opens the browser, where the app goes with you step by step.

[The installation guide](docs/en/install.md) has the rest: Docker, reading from the phone, updates and backups.

## Guides

| To | Read |
| --- | --- |
| Put it on a computer, update it and keep copies | [Install](docs/en/install.md) |
| Know what it can do | [Use it](docs/en/using.md) |
| Write a work in a folder | [Folder format](docs/en/folder-format.md) |
| Bring works from another place | [Write an extension](docs/en/extensions.md) |
| Have it in your language | [Translate](docs/en/translating.md) |
| Report a fault or change the code | [Contribute](docs/en/contributing.md) |
| Report a security problem | [Security](docs/en/security.md) |
| Know what is new | [Changes](CHANGELOG.md) |

## Extensions and rights

Extensions bring works from other places. This repository only has ones for open standards and for works of the public domain. It does not include, link to or recommend extensions for unauthorized sources, nor code that gets around DRM, payments or protections against bots. Use the app with works that you have the right to read.

## License

[MIT](LICENSE). The covers and drawings of the invented works were made for this project, some of them with an image generator.
