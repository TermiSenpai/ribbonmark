# Folder format

*[En castellano](../es/folder-format.md)*

How a work is written outside of the app, to watch its folder or to import it. It is also what the app gives when it exports a work as a folder.

```text
my-novel/
  work.yaml          title, author, synopsis, language, content warnings, series
  cover.jpg
  01-first-chapter.md
  media/
```

Chapters are Markdown, ordered by the number at the start of the file name. The first line, `# Title`, is the chapter title. Ribbonmark never writes to these folders.

## The data of the work

`work.yaml` only needs a `title`. For comics, `kind` is `comic`, `manga` or `webtoon`; `readingProfile` is `paged` for pages or `strip` for a vertical strip, and `readingDirection: rtl` is the Japanese one. A chapter that is read in another way says it at the top of its file, before the title, between two `---` lines: `readingProfile: paged`. A work that belongs to a series takes `series` and `seriesNumber`; `year`, `ageRating` and `originalTitle` are also shown when present.

## Beyond ordinary Markdown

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
