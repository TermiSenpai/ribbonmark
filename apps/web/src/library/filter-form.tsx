import type { WorkFilter, WorkSummary } from "@app/api-contract";
import { ChipChecks, ChipGroup, SelectField } from "@app/ui";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { type Facet, facetsOf, mediaKinds } from "../connectors/catalogue.ts";
import { kindText } from "../i18n.ts";

const ANY = "";
/** Beyond this, the ones with a single work are noise. */
const MAX_CHIPS = 16;
const RATINGS = [3, 4, 5];
const LENGTHS = { "60": 60, "300": 300 } as const;

/** Filters over the works there are: only what would find something is offered. */
export function FilterForm({
  works,
  filter,
  onChange,
}: {
  works: readonly WorkSummary[];
  filter: WorkFilter;
  onChange: (filter: WorkFilter) => void;
}) {
  const { t, i18n } = useTranslation();
  const facets = useMemo(() => facetsOf(works), [works]);
  const languages = useMemo(
    () => new Intl.DisplayNames(i18n.language, { type: "language" }),
    [i18n.language],
  );

  const set = <K extends keyof WorkFilter>(key: K, value: WorkFilter[K]) => {
    const { [key]: _, ...rest } = filter;
    const isEmpty = value === undefined || (Array.isArray(value) && value.length === 0);
    onChange(isEmpty ? rest : { ...rest, [key]: value });
  };
  const chips = (key: "kinds" | "genres" | "tags", label: string, name = (value: string) => value) => {
    const chosen = filter[key] ?? [];
    const offered = facets[key].slice(0, MAX_CHIPS).map(({ value }) => value);
    const options = [...offered, ...chosen.filter((value) => !offered.includes(value))];
    if (options.length < 2 && chosen.length === 0) return null;
    return (
      <ChipChecks
        label={label}
        options={options.map((value) => ({ value, label: name(value) }))}
        value={chosen}
        onChange={(value) => set(key, value)}
      />
    );
  };
  const select = (
    key: "authors" | "languages",
    label: string,
    any: string,
    facet: Facet[],
    name = (value: string) => value,
  ) =>
    (facet.length > 1 || filter[key]) && (
      <SelectField
        label={label}
        options={[
          { value: ANY, label: any },
          ...facet
            .map(({ value }) => ({ value, label: name(value) }))
            .sort((a, b) => a.label.localeCompare(b.label, i18n.language)),
        ]}
        value={filter[key]?.[0] ?? ANY}
        onChange={(value) => set(key, value === ANY ? undefined : [value])}
      />
    );
  const length = Object.entries(LENGTHS).find(([, minutes]) => minutes === filter.maxMinutes)?.[0] ?? ANY;

  return (
    <>
      {chips("kinds", t("library.kind"), (kind) => kindText(t, kind))}
      {chips("genres", t("library.genre"))}
      {chips("tags", t("library.tag"))}
      <ChipChecks
        label={t("library.with")}
        options={mediaKinds.map((value) => ({ value, label: t(`library.${value}`) }))}
        value={filter.media ?? []}
        onChange={(media) => set("media", media)}
      />
      <ChipGroup
        label={t("library.duration")}
        options={[
          { value: ANY, label: t("library.anyLength") },
          { value: "60", label: t("library.hour") },
          { value: "300", label: t("library.hours") },
        ]}
        value={length}
        onChange={(value) => set("maxMinutes", LENGTHS[value as keyof typeof LENGTHS])}
      />
      {(filter.minRating || works.some(({ rating }) => rating !== null)) && (
        <SelectField
          label={t("library.rating")}
          options={[
            { value: ANY, label: t("library.anyRating") },
            ...RATINGS.map((rating) => ({
              value: String(rating),
              label: t(rating === 5 ? "review.value" : "library.ratingFrom", { rating }),
            })),
          ]}
          value={String(filter.minRating ?? ANY)}
          onChange={(value) => set("minRating", Number(value) || undefined)}
        />
      )}
      {select("authors", t("library.authorship"), t("library.anyone"), facets.authors)}
      {select(
        "languages",
        t("library.language"),
        t("library.anyLanguage"),
        facets.languages,
        (value) => languages.of(value) ?? value,
      )}
    </>
  );
}
