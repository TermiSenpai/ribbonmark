# Using Ribbonmark

What the app does that is not seen at first sight. To put it on a computer, read [Install Ribbonmark](install.md).

- [People](#people)
- [Without connection](#without-connection)
- [Import and export](#import-and-export)
- [Catalogs and extensions](#catalogs-and-extensions)
- [From other reading apps](#from-other-reading-apps)
- [Your data](#your-data)
- [Folder format](#folder-format)

## People

"Administration" → "Users" makes a link for each person that you invite. They choose their name and password with it. A role says what they can do: administer, edit, read, or read only what suits their age. What each person reads, notes and chooses is theirs, and nobody else sees it in the app.

Whoever forgets their password needs a new link, from "Users". Let a second person administer too: nobody else can give one to the only person who does.

## Without connection

"Download", in the page of a work, keeps it on that device, whole or by chapters. "Downloads" says what there is and frees space. What you read, note and choose without connection waits on the device and reaches the server when it is back. If you read further on another device, the reader asks before it takes you there.

On iPhone and iPad, install the app first: in Safari, Share and then "Add to Home Screen". Otherwise the system can delete what was downloaded.

"Settings" → "Notifications" turns on notices in each device: new chapters, finished downloads, imports with problems and a reading reminder. They go encrypted through the notice service of your browser (Google, Mozilla, Apple or Microsoft). Until somebody turns them on, nothing is sent.

## Import and export

"Create" → "Import files" takes EPUB, PDF, CBZ, DOCX, Markdown, TXT and HTML files, pictures, ZIP files with them, or a whole folder. Before anything enters the library you can join, divide, rename or leave out chapters and correct the data. If the work is already there, you can replace it and keep your progress and notes.

The pages of a PDF are kept as pictures, with their text to search in it. Pictures on their own are the pages of a comic, with a chapter for each folder; `ComicInfo.xml` is read if there is one.

The menu of a work exports it as EPUB 3, as CBZ if it is made of pictures, as a folder in the format below, or as a complete copy to import in another Ribbonmark. Books with DRM are not supported.

## Catalogs and extensions

"Create" → "Search a catalog" finds works in another server, in your own cloud or in a public library, and brings them through the same review as a file. Works that are published by chapters can be followed: the new ones are added by themselves.

Catalogs come from extensions, that are off until somebody turns them on in "Administration" → "Extensions". Three are included: OPDS catalogs, WebDAV folders (Nextcloud, a NAS) and a sample with public domain poems. Others can be added from a file or from a repository. An extension is code written by somebody else, so each one runs shut in: it only reaches the addresses that it declares and the ones that you write, never your library, your files or the rest of your home network. Even so, install only the ones that you know, and use them with works that you have the right to read.

[Writing an extension](extensions.md) explains how to make one.

## From other reading apps

"Settings" → "Account and sessions" → "Create a key" gives the address and the key to read your library in any app that knows OPDS, also in a reader with an electronic ink screen. The user is your name in Ribbonmark. Each app has its own key, that can be deleted without changing your password, and only sees what you see. What you read in them does not come back here.

## Your data

"Settings" → "Privacy and data" downloads your progress, notes, lists and settings in one file, and brings them into another Ribbonmark. Works are matched by title and authors, so add them there first. The history of what you read can be turned off or deleted there; your place in every work stays.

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
