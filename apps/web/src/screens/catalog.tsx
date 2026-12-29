import { type CatalogWork, catalogPictureUrl } from "@app/api-contract";
import {
  Button,
  EmptyState,
  ListRows,
  Notice,
  PageHeader,
  SearchField,
  SelectField,
  SwitchRow,
  WorkGrid,
  WorkGridPlaceholder,
} from "@app/ui";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { CircleAlert, Folder, SearchX } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../account/form-dialog.tsx";
import { api, queries, refreshImports } from "../api.ts";
import { cardText, catalogItems, fileText, summaryText } from "../connectors/catalogs.ts";
import { refusalText } from "../i18n.ts";
import type { CatalogPlace } from "../library/catalog-place.ts";
import styles from "./catalog.module.css";
import { Problem, problemCode } from "./problem.tsx";
import screens from "./screens.module.css";

/** One of the other places: its sections, its works and what is found in it. */
export function CatalogScreen({ catalogId, place }: { catalogId: string; place: CatalogPlace }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { path, title, text: searched, work } = place;
  const { history } = useRouter();
  // Closing a work goes back, if it was opened from here, so that the way back is not walked twice.
  const wasOpenedHere = useRef(false);
  const [text, setText] = useState(searched ?? "");
  const { data: catalogs, error, refetch } = useQuery(queries.catalogs);
  const catalog = catalogs?.find(({ id }) => id === catalogId);
  if (!catalog) {
    if (!catalogs && !error) return null;
    return <Problem code={catalogs ? "notFound" : problemCode(error)} onRetry={() => void refetch()} />;
  }

  const go = (search: CatalogPlace, replace = false) =>
    void navigate({
      to: "/create/catalogs/$catalogId",
      params: { catalogId },
      search,
      replace,
      resetScroll: false,
    });
  const look = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim()) go({ text: text.trim() });
  };
  const isInside = path !== undefined || searched !== undefined;
  const root = <Link to="/create/catalogs/$catalogId" params={{ catalogId }} />;
  return (
    <div className={screens.page}>
      <PageHeader
        title={searched ? t("catalogs.found", { text: searched }) : (title ?? catalog.name)}
        text={
          isInside ? (
            <Link to="/create/catalogs/$catalogId" params={{ catalogId }}>
              {catalog.name}
            </Link>
          ) : (
            catalog.description
          )
        }
        back={
          isInside
            ? { label: t("catalogs.backTo", { name: catalog.name }), link: root }
            : { label: t("catalogs.back"), link: <Link to="/create/catalogs" /> }
        }
        hasMainAction
        actions={
          catalog.canSearch && (
            <search className={styles.search}>
              <form onSubmit={look}>
                <SearchField
                  label={t("catalogs.search")}
                  enterKeyHint="search"
                  maxLength={200}
                  value={text}
                  onChange={(value) => {
                    setText(value);
                    if (value === "" && searched) go({});
                  }}
                />
              </form>
            </search>
          )
        }
      />
      {catalog.canBrowse || searched ? (
        <Entries
          key={searched}
          catalogId={catalogId}
          place={place}
          onOpen={() => {
            wasOpenedHere.current = true;
          }}
        />
      ) : (
        <EmptyState
          icon={<SearchX size="2rem" aria-hidden />}
          title={t("catalogs.prompt")}
          text={t("catalogs.promptText")}
        />
      )}
      {work && (
        <WorkDialog
          key={work}
          catalogId={catalogId}
          work={work}
          onClose={() => {
            if (wasOpenedHere.current) history.back();
            else go(withoutWork(place), true);
            wasOpenedHere.current = false;
          }}
        />
      )}
    </div>
  );
}

const withoutWork = ({ work: _, ...place }: CatalogPlace): CatalogPlace => place;

function Entries({
  catalogId,
  place,
  onOpen,
}: {
  catalogId: string;
  place: CatalogPlace;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const { path, text } = place;
  const { data, error, isFetchNextPageError, isFetchingNextPage, hasNextPage, fetchNextPage, refetch } =
    useInfiniteQuery(queries.catalogEntries(catalogId, { path, text }));
  if (!data) {
    if (!error) return <WorkGridPlaceholder label={t("catalogs.loading")} />;
    return (
      <EmptyState
        icon={<CircleAlert size="2rem" aria-hidden />}
        title={t("catalogs.failed")}
        text={refusalText(t, error)}
        action={<Button onClick={() => void refetch()}>{t("catalogs.retry")}</Button>}
      />
    );
  }
  const { sections, works } = catalogItems(data.pages);
  if (sections.length === 0 && works.length === 0) {
    return (
      <EmptyState
        icon={<SearchX size="2rem" aria-hidden />}
        title={text ? t("catalogs.notFound", { text }) : t("catalogs.nothing")}
        text={t(text ? "catalogs.notFoundText" : "catalogs.nothingText")}
      />
    );
  }
  const params = { catalogId };
  return (
    <>
      {sections.length > 0 && (
        <ListRows
          rows={sections.map((section) => ({
            id: section.id,
            icon: <Folder size="1.25rem" aria-hidden />,
            title: section.title,
            detail: section.text,
            link: (
              <Link
                to="/create/catalogs/$catalogId"
                params={params}
                search={{ path: section.id, title: section.title }}
              />
            ),
          }))}
        />
      )}
      {works.length > 0 && (
        <WorkGrid
          items={works.map((work) => ({
            id: work.id,
            title: work.title,
            meta: cardText(work, t),
            cover: {
              title: work.title,
              authors: work.authors.join(", "),
              src: work.cover ? catalogPictureUrl(catalogId, work.cover) : undefined,
            },
            link: (
              <Link
                to="/create/catalogs/$catalogId"
                params={params}
                search={{ ...place, work: work.id }}
                onClick={onOpen}
                resetScroll={false}
              />
            ),
          }))}
        />
      )}
      <div role="alert">
        {isFetchNextPageError && <Notice tone="warning">{refusalText(t, error)}</Notice>}
      </div>
      {hasNextPage && (
        <div className={styles.more}>
          <Button disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>
            {t("catalogs.more")}
          </Button>
        </div>
      )}
    </>
  );
}

/** What there is of a work, and how to bring it. */
function WorkDialog({ catalogId, work, onClose }: { catalogId: string; work: string; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { data, error } = useQuery(queries.catalogWork(catalogId, work));
  const [file, setFile] = useState(0);
  const [follow, setFollow] = useState(true);
  const files = data?.files ?? [];
  const hasChapters = files.length === 0 && (data?.chapters.length ?? 0) > 0;
  return (
    <FormDialog
      title={data?.title ?? t(error ? "catalogs.failed" : "catalogs.opening")}
      text={data ? summaryText(data, i18n.language, t) : error ? refusalText(t, error) : undefined}
      action={t("catalogs.add")}
      ready={files.length > 0 || hasChapters}
      onSubmit={async () => {
        const { id } = await api.bringWork(catalogId, {
          work,
          file: hasChapters ? null : file,
          follow: hasChapters && follow,
        });
        void refreshImports();
        await navigate({ to: "/create/import/$importId", params: { importId: id } });
      }}
      // It is not here any more once it leads to the import.
      onClose={() => {
        if (window.location.pathname.startsWith("/create/catalogs/")) onClose();
      }}
    >
      {data && (
        <div className={styles.about}>
          <Contents work={data} file={file} onFile={setFile} />
          {hasChapters && (
            <SwitchRow
              label={t("catalogs.follow")}
              text={t("catalogs.followText")}
              checked={follow}
              onChange={setFollow}
            />
          )}
          {data.workId && (
            <Notice>
              {t("catalogs.already")}{" "}
              <Link to="/works/$workId" params={{ workId: data.workId }}>
                {t("catalogs.seeOwn")}
              </Link>
            </Notice>
          )}
          <p className={styles.muted}>
            {t(files.length > 0 || hasChapters ? "catalogs.how" : "catalogs.empties")}
          </p>
        </div>
      )}
    </FormDialog>
  );
}

function Contents({
  work: { files, chapters },
  file,
  onFile,
}: {
  work: CatalogWork;
  file: number;
  onFile: (index: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const [first] = files;
  if (!first) return chapters.length > 0 && <p>{t("work.chapters", { count: chapters.length })}</p>;
  if (files.length === 1) return <p>{fileText(first, i18n.language)}</p>;
  return (
    <SelectField
      label={t("catalogs.file")}
      options={files.map((one, index) => ({ value: String(index), label: fileText(one, i18n.language) }))}
      value={String(file)}
      onChange={(value) => onFile(Number(value))}
    />
  );
}
