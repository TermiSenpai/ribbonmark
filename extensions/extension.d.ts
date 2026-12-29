/** All that an extension has, besides JavaScript itself. There is no `Intl`, nor timers, nor modules to import. */

type FetchOptions = {
  /** `GET` if it does not say. Also `HEAD`, `POST` and `PROPFIND`. */
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  /** For the places that ask for a name and a password. */
  auth?: { user: string; password?: string };
};
type Answer = {
  status: number;
  /** From 200 to 299. */
  ok: boolean;
  /** Where it ended, when it was sent to another address. */
  url: string;
  headers: Record<string, string>;
  text(): Promise<string>;
  // biome-ignore lint/suspicious/noExplicitAny: nobody knows what is in it.
  json(): Promise<any>;
};
/** The server asks for the page. Only to the `hosts` of the manifest and to the addresses of its settings. */
declare function fetch(url: string, options?: FetchOptions): Promise<Answer>;

type TreeNode = { name: string; attributes: Record<string, string>; children: (TreeNode | string)[] };
declare function parseHtml(source: string): TreeNode;
/** The names have no prefix: `dc:title` is `title`. */
declare function parseXml(source: string): TreeNode;
/** All the elements with that name, however deep. */
declare function find(node: TreeNode | string, name: string): TreeNode[];
/** Its text, with single spaces. */
declare function textOf(node: TreeNode | string | undefined): string;
/** The complete address of a link. Empty if it makes no sense. */
declare function resolveUrl(address: string, base?: string): string;
/** What it says goes to the log of the server. */
declare const console: Record<"log" | "info" | "warn" | "error", (...values: unknown[]) => void>;

type Manifest = {
  /** Like `org.example.library`. It is the same in all its versions. */
  id: string;
  name: string;
  version: string;
  api: 1;
  description?: string;
  /** Like `example.org`, or `*.example.org` for everything under it. */
  hosts?: string[];
  settings?: ({ key: string; label: string; help?: string } & (
    | { type: "text" | "password" | "switch" }
    /** The extension can go to it, also inside the home network. */
    | { type: "address"; required?: boolean }
    | { type: "choice"; options: { value: string; label: string }[] }
  ))[];
  /** The language of all these texts. English, if it is not said. */
  language?: string;
  /** The same texts in others, like `{ es: { name: "…" } }`. What one lacks stays as it is above. */
  translations?: Record<
    string,
    {
      name?: string;
      description?: string;
      /** By the `key` of each one, and its options by their `value`. */
      settings?: Record<string, { label?: string; help?: string; options?: Record<string, string> }>;
    }
  >;
};
type Settings = Record<string, string>;

type Kind =
  "novel" | "light-novel" | "short-story" | "manga" | "comic" | "webtoon" | "artbook" | "magazine" | "other";
type Card = {
  id: string;
  title: string;
  authors?: string[];
  cover?: string | null;
  /** What tells it from the others: its format, its last chapter. */
  text?: string;
};
type Page = {
  sections?: { id: string; title: string; text?: string }[];
  works?: Card[];
  /** What `next` will be to go on. */
  next?: string | null;
};
type Work = Card & {
  synopsis?: string;
  language?: string | null;
  kind?: Kind | null;
  status?: "ongoing" | "completed" | "hiatus" | "cancelled" | null;
  tags?: string[];
  /** With files, one of them is brought. Without them, its chapters. */
  files?: { url: string; name: string; size?: number | null }[];
};
type Chapter = { html: string; baseUrl?: string } | { pages: string[] };
