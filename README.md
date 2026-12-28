# Ribbonmark

A self-hosted web app for reading novels with images, GIFs, video and audio, from a single chapter to a long series.

It is in early development. Today it reads works from folders on your computer, remembers the exact line where you stopped, plays their media, keeps your highlights, notes and bookmarks, finds works and sentences in a library of thousands, and picks up changes to the files while you read. It only answers to the computer it runs on.

## Run it

You need Node 24.11 or later and pnpm 11.

1. Install the dependencies: `pnpm install`
2. Copy `.env.example` to `.env` and set `LINKED_FOLDERS` to the folders with your works.
3. Run `pnpm read` and open <http://localhost:4300>. On Windows you can double-click `read.cmd`.

`pnpm read:update` builds the current code and replaces the version you read in. If it is open, the new one starts the next time you open it. Your progress is kept in `.data/reading`.

## Folder format

```text
my-novel/
  work.yaml          title, author, synopsis, language, content warnings, series
  cover.jpg
  01-first-chapter.md
  media/
```

Chapters are Markdown, ordered by the number at the start of the file name. The first line, `# Title`, is the chapter title. Ribbonmark never writes to these folders.

`work.yaml` only needs a `title`. A work that belongs to a series takes `series` and `seriesNumber`; `year`, `ageRating` and `originalTitle` are also shown when present.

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

In a `chat`, each line starts with the name in bold: `**Ana:** Are you there?`. With two speakers, each one gets a side.

## Develop

`pnpm dev` starts the development version on <http://localhost:4310>, with its own data and some invented works to fill the library (`pnpm dev --no-samples` leaves them out). `pnpm check` runs every check. [CLAUDE.md](CLAUDE.md) describes the architecture and its rules.

## License

[MIT](LICENSE)
