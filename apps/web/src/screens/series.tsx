import type { WorkSummary } from "@app/api-contract";
import { ButtonLink, PageHeader, SwitchRow, WorkGrid } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { queries, usePreferences } from "../api.ts";
import { booksOf, progressOfWork } from "../connectors/catalogue.ts";
import { percentOf } from "../connectors/library.ts";
import { chapterLink, workItem, workLink } from "../library/work-items.tsx";
import { Problem, problemCode } from "./problem.tsx";
import styles from "./screens.module.css";

export function SeriesScreen({ name }: { name: string }) {
  const { t, i18n } = useTranslation();
  const { data: works, error, refetch } = useQuery(queries.works);
  const { preferences, change } = usePreferences();
  const books = useMemo(() => booksOf(name, works ?? []), [works, name]);
  if (error && !works) return <Problem code={problemCode(error)} onRetry={() => void refetch()} />;
  if (!works) return null;
  if (books.length === 0) return <Problem code="notFound" />;

  const authors = [...new Set(books.flatMap((work) => work.authors))];
  const count = t("series.books", { count: books.length });
  const next =
    books.find(({ state }) => state === "reading") ?? books.find(({ state }) => state !== "finished");
  const { groupedSeries = [], endingSeries = [] } = preferences;
  const without = (names: string[]) => names.filter((other) => other !== name);

  return (
    <div className={styles.page}>
      <PageHeader
        title={name}
        text={
          authors.length > 0
            ? t("series.by", {
                authors: new Intl.ListFormat(i18n.language).format(authors),
                books: count,
              })
            : t("series.only", { books: count })
        }
        back={{ label: t("nav.back"), link: <Link to="/library" /> }}
        hasMainAction
        actions={
          next && (
            <ButtonLink
              variant="primary"
              link={next.reading && next.next ? chapterLink(next.next.id) : workLink(next)}
            >
              {next.seriesNumber === null
                ? t("series.keepGoing")
                : t(next.reading ? "series.continue" : "series.start", { number: next.seriesNumber })}
            </ButtonLink>
          )
        }
      />
      <WorkGrid
        size="lg"
        items={books.map((work) => ({
          ...workItem(work, t),
          title:
            work.seriesNumber === null
              ? work.title
              : t("series.book", { number: work.seriesNumber, title: work.title }),
          meta: standing(work, t),
        }))}
      />
      <div>
        <SwitchRow
          divided
          label={t("series.offer")}
          text={t("series.offerText")}
          checked={!endingSeries.includes(name)}
          onChange={(isOffered) =>
            change({ endingSeries: isOffered ? without(endingSeries) : [...endingSeries, name] })
          }
        />
        <SwitchRow
          divided
          label={t("series.group")}
          text={t("series.groupText")}
          checked={groupedSeries.includes(name)}
          onChange={(isGrouped) =>
            change({ groupedSeries: isGrouped ? [...groupedSeries, name] : without(groupedSeries) })
          }
        />
      </div>
    </div>
  );
}

const standing = (work: WorkSummary, t: TFunction) =>
  work.state === "reading"
    ? t("work.read", { percent: percentOf(progressOfWork(work)) })
    : t(`state.${work.state}`);
