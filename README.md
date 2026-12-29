# Ribbonmark

*[En castellano](README.es.md)*

A web app of your own for reading novels with images, GIFs, video and audio, from a single chapter to a long series. It also reads comics, manga, vertical strips and PDF. It runs on your computer or your server, and you read from any device.

- **It keeps your place**, to the line or the page, on every device. In the reader, scrolling only scrolls.
- **Media inside the text**: pictures, galleries, video and sound, with letters, chats and other story blocks.
- **Your works as you have them**: watch a folder without touching it, import EPUB, PDF, CBZ, DOCX, Markdown and more, or write in its editor. Everything can be exported.
- **Highlights, notes and bookmarks**, that find their place again when the text changes.
- **A library for one work or for thousands**, with lists, series, filters and search inside the text.
- **Without connection**: install it, download works and go on reading.
- **For several people**, each with their account, their progress and the libraries that they may see.
- **Reading aloud**, private statistics, light and dark modes, and settings for those who need another letter, more contrast or less movement.
- **In Spanish and English.** [Any other language](TRANSLATING.md) is a single file.

It sends nothing about you to anybody: there is no telemetry.

## Try it

With [Node 24.11 or later](https://nodejs.org) and Git:

```sh
git clone <address of this repository> ribbonmark
cd ribbonmark
node scripts/read.ts
```

On Windows you can double-click `read.cmd` instead of the last line. The first time it prepares everything and opens the browser, where the app goes with you step by step: your user name and password, your works, your devices and your backups. [Install Ribbonmark](docs/install.md) explains it step by step, also with Docker, and how to read from the phone, update it, and keep and restore copies.

## Learn more

- [Install Ribbonmark](docs/install.md)
- [Using Ribbonmark](docs/using.md): people, reading without connection, catalogs, the format of a folder
- [Write an extension](docs/extensions.md)
- [Translate it](TRANSLATING.md)
- [Contribute](CONTRIBUTING.md)
- [Changes](CHANGELOG.md)
- [Security](SECURITY.md)

## Extensions and rights

Extensions bring works from other places. This repository only has ones for open standards and for works of the public domain. It does not include, link to or recommend extensions for unauthorized sources, nor code that gets around DRM, payments or protections against bots. Use the app with works that you have the right to read.

## License

[MIT](LICENSE)
