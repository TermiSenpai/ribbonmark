import type { CatalogEntries, CatalogWork, Extension, Following, Network } from "@app/api-contract";
import { OPDS_PATH } from "@app/api-contract";
import { formatTimeAgo } from "@app/i18n";
import type { TFunction } from "i18next";
import { codeText } from "../i18n.ts";
import { addressFor } from "./admin.ts";
import { sizeText } from "./files.ts";

const SYNOPSIS = 420;
/** Where the name of a language has a capital letter also inside a sentence. */
const CAPITALS = /^(?:de|en|nl)\b/;

type Card = CatalogEntries["works"][number];

export const cardText = ({ workId, text, authors }: Card, t: TFunction) =>
  workId ? t("catalogs.here") : text || authors.join(", ");

const withoutRepeated = <T extends { id: string }>(items: T[]) => [
  ...new Map(items.map((item) => [item.id, item])).values(),
];

/** What has arrived of a catalog until now, that comes in parts. */
export const catalogItems = (pages: readonly CatalogEntries[]) => ({
  sections: withoutRepeated(pages.flatMap(({ sections }) => sections)),
  works: withoutRepeated(pages.flatMap(({ works }) => works)),
});

export function fileText({ name, size }: CatalogWork["files"][number], language: string): string {
  const format = (name.split(".").at(-1) ?? name).toUpperCase();
  return size === null ? format : `${format}, ${sizeText(size, language)}`;
}

/** Who wrote it, in which language and what it is about, in a few lines. */
export function summaryText(
  { authors, language, synopsis }: CatalogWork,
  shown: string,
  t: TFunction,
): string {
  const name = languageName(language, shown);
  const by = [authors.join(", "), name && t("catalogs.inLanguage", { language: name })].filter(Boolean);
  const about = shorten(synopsis.replace(/\s+/g, " ").trim());
  return [by.length > 0 && `${by.join(", ")}.`, about].filter(Boolean).join(" ");
}

/** Other places write whatever they want in it. */
function languageName(code: string | null, shown: string): string | undefined {
  try {
    if (!code) return undefined;
    const name = new Intl.DisplayNames(shown, { type: "language", fallback: "none" }).of(code);
    // Safari writes them as if they were alone.
    return CAPITALS.test(shown) ? name : name?.toLocaleLowerCase(shown);
  } catch {
    return undefined;
  }
}

function shorten(text: string): string {
  if (text.length <= SYNOPSIS) return text;
  const cut = text.slice(0, SYNOPSIS);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), SYNOPSIS / 2)).replace(/[\s.,;:]+$/, "")}…`;
}

/** The only places where an extension can go. */
export function addressesOf({ hosts, settings }: Pick<Extension, "hosts" | "settings">): string[] {
  const written = settings.flatMap(({ type, value }) =>
    type === "address" && typeof value === "string" ? (URL.parse(value)?.host ?? []) : [],
  );
  return [...new Set([...hosts, ...written])];
}

/** Where another app finds this library. */
export const opdsAddress = (here: URL | Location, network: Network | undefined) =>
  addressFor(OPDS_PATH, here, network);

export function followingText(
  { source, active, checkedAt, error }: Following,
  language: string,
  t: TFunction,
  now = new Date(),
): string {
  if (!active) return t("following.off", { source });
  const from = t("following.from", { source });
  const state = error
    ? codeText(t, error)
    : t("following.checked", { when: formatTimeAgo(new Date(checkedAt), language, t, now) });
  return `${from} ${state}`;
}
