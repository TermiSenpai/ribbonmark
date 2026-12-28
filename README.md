# Ribbonmark

A self-hosted web app for reading novels with images, GIFs, video and audio, from a single chapter to a long series.

It is in early development. Today it reads works from folders on your computer, remembers the exact line where you stopped, and picks up changes to the files while you read. It only answers to the computer it runs on.

## Run it

You need Node 24.11 or later and pnpm 11.

1. Install the dependencies: `pnpm install`
2. Copy `.env.example` to `.env` and set `LINKED_FOLDERS` to the folders with your works.
3. Run `pnpm read` and open <http://localhost:4300>. On Windows you can double-click `read.cmd`.

`pnpm read:update` builds the current code and replaces the version you read in. Your progress is kept in `.data/reading`.

## Folder format

```text
my-novel/
  work.yaml          title, author, synopsis, language, content warnings
  cover.jpg
  01-first-chapter.md
  media/
```

Chapters are Markdown, ordered by the number at the start of the file name. The first line, `# Title`, is the chapter title. Ribbonmark never writes to these folders.

## Develop

`pnpm dev` starts the development version on <http://localhost:4310>, with its own data. `pnpm check` runs every check. [CLAUDE.md](CLAUDE.md) describes the architecture and its rules.

## License

[MIT](LICENSE)
