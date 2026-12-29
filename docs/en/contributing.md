# Contribute to Ribbonmark

*[En castellano](../es/contributing.md)*

Thank you for your help. Corrections, translations, ideas and reports are all welcome, in English or in Spanish. By taking part you accept the [code of conduct](code-of-conduct.md).

- **Something fails**: open an issue with the steps to repeat it. If it is about security, follow [these steps](security.md) instead.
- **You want something new**: open an issue before you write it. That way nobody works on something that does not fit.
- **You want it in your language**: [translate it](translating.md). You do not need to program.
- **You want works from another place**: [write an extension](extensions.md), in a repository of yours.

## Prepare the project

You need [Node 24.11 or later](https://nodejs.org), pnpm 11 and Git.

```sh
git clone https://github.com/TermiSenpai/ribbonmark.git
cd ribbonmark
pnpm install
pnpm dev
```

Open <http://localhost:4310> and come in with `admin` and `admin`. This version has invented works to try things with, and its data is in `.data/dev`: delete that folder to start again.

Before you send a change:

```sh
pnpm check
```

It checks types, format, styles, the limits between packages and the tests. `pnpm lint:fix` corrects the format. `pnpm vitest run <file>` runs one test.

What depends on the service worker, like reading without connection, does not work in `pnpm dev`. Try it with `pnpm read`.

## How it is made

[CLAUDE.md](../../CLAUDE.md) describes the architecture and the rules that are easy to break. It is written for an assistant, but it is the best summary for a person too. These matter most:

- **Each package has one job.** `packages/ui` only draws, `packages/reader` asks nothing of the network, and importers do not write in the database. `pnpm check` fails if a package reaches where it should not.
- **The interface is not touched in passing.** Change it for something new, for a visual or accessibility fault, or for a design agreed in an issue.
- **Colors and measures come from `design/tokens.json`**, and sizes are in `rem`, so that everything grows with the screen.
- **No text is written in the code.** It goes in `es.json` and `en.json`, both at once.
- **What somebody cannot see does not exist for them.** Every route of the server says who can use it.

## Send a change

1. Write a test that fails without your change. For a fault, it is the one that repeats it.
2. Keep to one thing for each pull request.
3. If something is seen, look at it on a phone and on a big screen, in light and in dark, and with only the keyboard. Attach a picture.
4. Write code, comments and commits in English. A commit starts with its kind: `feat:`, `fix:`, `docs:`, `refactor:` or `test:`.
5. If you change what a guide says, change it in both languages: [docs/en](.) and [docs/es](../es) have the same files, with the names of the buttons in each language.
6. If it matters to those who use the app, add a line in "Unreleased" of [CHANGELOG.md](../../CHANGELOG.md), and the same one in [CHANGELOG.es.md](../../CHANGELOG.es.md).

Test files use invented works or works of the public domain, never those of somebody else.

## What does not enter

Extensions for unauthorized sources, links to them, or code that gets around DRM, payments or protections against bots. They put the project and those who take part in it at risk.

## Publish a version

For maintainers: change the name of "Unreleased" in both files of changes to the number and the date, like `## 1.2.0 (2027-01-15)`, and push a tag `v1.2.0`. The checks run, and then the image and the notes are published.

## License

Your contribution is published under the [MIT license](../../LICENSE) of the project.
