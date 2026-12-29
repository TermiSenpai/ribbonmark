/** The guides: the same ones in each language, and links that go somewhere. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const markdown = (folder: string) =>
  readdirSync(join(root, folder))
    .filter((name) => name.endsWith(".md"))
    .map((name) => join(folder, name).replaceAll("\\", "/"));

/** What is inside of a block of code is neither a heading nor a link. */
const withoutCode = (text: string) => text.replace(/^( *)```[\s\S]*?^\1```/gm, "");
const headings = (path: string) =>
  [...withoutCode(read(path)).matchAll(/^(#+) (.+)$/gm)].map(([, level, title]) => ({
    level: level!.length,
    title: title!,
  }));

/** The name that GitHub gives to a heading. */
const slug = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M} _-]/gu, "")
    .replaceAll(" ", "-");

const pairs = [
  ["README.md", "README.es.md"],
  ["CHANGELOG.md", "CHANGELOG.es.md"],
  ...markdown("docs/en").map((path) => [path, path.replace("docs/en", "docs/es")]),
] as [string, string][];

describe("the two languages", () => {
  it("have the same guides", () => {
    expect(markdown("docs/es")).toEqual(
      markdown("docs/en").map((path) => path.replace("docs/en", "docs/es")),
    );
  });

  it.each(pairs)("%s says the same as %s", (english, spanish) => {
    expect(headings(spanish).map(({ level }) => level)).toEqual(headings(english).map(({ level }) => level));
  });

  it.each(pairs.flat())("%s only sends to the other language to change it", (path) => {
    const other = /\.es\.md$|docs\/es\//.test(path) ? /\/en\/|README\.md|CHANGELOG\.md/ : /\/es\/|\.es\.md/;
    const change = /^(\*\[|\*\*English|\[English)/;
    const lines = withoutCode(read(path))
      .split("\n")
      .filter((line) => !change.test(line) && links(line).some((link) => other.test(link)));
    // Whoever contributes keeps both languages, so that guide names both.
    if (!/contributing|translating/.test(path)) expect(lines).toEqual([]);
  });
});

const everything = [
  ...markdown("."),
  ...markdown(".github"),
  ...["docs", "docs/en", "docs/es", "docs/plans", "docs/specs"].flatMap(markdown),
];

describe("links", () => {
  it.each(everything)("%s", (path) => {
    const broken = links(withoutCode(read(path))).filter((link) => {
      if (/^[a-z]+:/.test(link)) return false;
      const [file = "", anchor] = link.split("#");
      const target = file ? join(root, dirname(path), decodeURI(file)) : join(root, path);
      if (!existsSync(target)) return true;
      if (!anchor) return false;
      return !headings(relative(root, target)).some(({ title }) => slug(title) === decodeURI(anchor));
    });
    expect(broken).toEqual([]);
  });
});

function links(text: string) {
  return [...text.matchAll(/\]\(([^)\s]+)\)|(?:src|srcset|href)="([^"]+)"/g)].map(
    ([, link, attribute]) => link ?? attribute!,
  );
}
