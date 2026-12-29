import type { WorkState, WorkSummary } from "@app/api-contract";
import { librarySorts, libraryViews, workStates } from "@app/api-contract";
import { formatTimeAgo } from "@app/i18n";
import {
  Button,
  EmptyState,
  IconButton,
  iconButtonClass,
  Menu,
  type MenuItem,
  PageHeader,
  SelectionActions,
  SidePanel,
  TabLinks,
  ViewSwitch,
  WorkGrid,
  WorkGridPlaceholder,
  WorkRows,
  WorkTable,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowDownUp,
  BookmarkPlus,
  CheckCheck,
  CircleDot,
  CirclePlay,
  CircleX,
  EllipsisVertical,
  LayoutGrid,
  LibraryBig,
  List,
  ListFilter,
  Pause,
  SlidersHorizontal,
  Table2,
  X,
} from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { queries, usePreferences } from "../api.ts";
import {
  filterOf,
  groupSeries,
  type LibrarySearch,
  type LibrarySort,
  type LibraryView,
  matches,
  progressOfWork,
  searchOf,
  sortWorks,
} from "../connectors/catalogue.ts";
import { coverOf, percentOf, readingTime, stateTones } from "../connectors/library.ts";
import { kindText } from "../i18n.ts";
import { FilterForm } from "../library/filter-form.tsx";
import { ListEditor } from "../library/list-editor.tsx";
import { useGrowing } from "../library/use-growing.ts";
import { useMedia } from "../library/use-media.ts";
import { useWorkActions, WorkMenu } from "../library/work-actions.tsx";
import { shelfItem, workItem, workLink } from "../library/work-items.tsx";
import { useDownloads } from "../offline/use-offline.ts";
import styles from "./library.module.css";
import { Problem, problemCode } from "./problem.tsx";

/** Below this width the table has no room and its works are listed. */
const TABLE_QUERY = "(width >= 70rem)";
const viewIcons = { grid: LayoutGrid, list: List, table: Table2 };

export function LibraryScreen({ search }: { search: LibrarySearch }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { data: works, error, refetch } = useQuery(queries.works);
  const { preferences, isLoaded, change: savePreferences } = usePreferences();
  const [isFiltering, setFiltering] = useState(false);
  const [newList, setNewList] = useState(false);
  const hasTable = useMedia(TABLE_QUERY);
  const downloads = useDownloads();

  const sort = search.sort ?? preferences.library?.sort ?? "recent";
  const chosenView = search.view ?? preferences.library?.view ?? "grid";
  const view = chosenView === "table" && !hasTable ? "list" : chosenView;
  const filter = useMemo(() => filterOf(search), [search]);
  const wanted = useDeferredValue(filter);
  const isKept = search.kept ?? false;
  const filtered = useMemo(
    () =>
      (works ?? []).filter(
        (work) => matches(work, wanted) && (!isKept || downloads.some(({ workId }) => workId === work.id)),
      ),
    [works, wanted, isKept, downloads],
  );
  const shown = useMemo(
    () =>
      sortWorks(
        search.state ? filtered.filter(({ state }) => state === search.state) : filtered,
        sort,
        i18n.language,
      ),
    [filtered, search.state, sort, i18n.language],
  );
  if (error && !works) return <Problem code={problemCode(error)} onRetry={() => void refetch()} />;

  const go = (next: LibrarySearch) => void navigate({ to: "/library", search: next, replace: true });
  const arrange = (next: { view?: LibraryView; sort?: LibrarySort }) => {
    savePreferences({ library: { view: chosenView, sort, ...next } });
    const { view: _, sort: __, ...rest } = search;
    go(rest);
  };
  /** The section, without the filters. */
  const section: LibrarySearch = {
    ...(search.state && { state: search.state }),
    ...(search.kept && { kept: search.kept }),
  };
  const filters = Object.keys(filter).length;
  const isEmpty = works?.length === 0;
  const states = workStates.filter(
    (state) => state !== "dropped" || search.state === state || works?.some((work) => work.state === state),
  );
  const options = <T extends string>(
    values: readonly T[],
    current: T,
    name: (value: T) => string,
    choose: (value: T) => void,
  ): MenuItem[] =>
    values.map((value) => ({
      id: value,
      label: name(value),
      checked: value === current,
      onSelect: () => choose(value),
    }));
  const sortItems = options(
    librarySorts,
    sort,
    (value) => sortName(value),
    (value) => arrange({ sort: value }),
  );
  function sortName(value: LibrarySort) {
    if (value === "title") return t("library.byTitle");
    return t(value === "rating" ? "library.byRating" : `library.${value}`);
  }

  return (
    <div className={styles.library}>
      <PageHeader
        title={t("library.title")}
        text={
          works &&
          !isEmpty &&
          t("library.summary", {
            works: t("library.works", { count: works.length }),
            count: works.filter(({ state }) => state === "reading").length,
          })
        }
        actions={
          !isEmpty && (
            <>
              <span className={styles.wide}>
                <ViewSwitch
                  label={t("library.view")}
                  options={libraryViews
                    .filter((value) => value !== "table" || hasTable)
                    .map((value) => {
                      const Icon = viewIcons[value];
                      return {
                        value,
                        label: t(`library.${value}`),
                        icon: <Icon size="1.25rem" aria-hidden />,
                      };
                    })}
                  value={view}
                  onChange={(next) => arrange({ view: next })}
                />
                <Menu label={`${t("library.sort")}: ${sortName(sort)}`} look="secondary" items={sortItems}>
                  <ArrowDownUp size="1.125rem" aria-hidden />
                  {sortName(sort)}
                </Menu>
              </span>
              <span className={styles.narrow}>
                <IconButton
                  label={filters > 0 ? t("library.filtersCount", { count: filters }) : t("library.filters")}
                  onClick={() => setFiltering(true)}
                >
                  <ListFilter size="1.375rem" aria-hidden />
                </IconButton>
                <Menu
                  label={t("library.options")}
                  className={iconButtonClass()}
                  items={[
                    ...options(
                      ["grid", "list"],
                      view,
                      (value) => t(`library.${value}`),
                      (next) => arrange({ view: next }),
                    ),
                    "separator",
                    ...sortItems,
                  ]}
                >
                  <EllipsisVertical size="1.375rem" aria-hidden />
                </Menu>
              </span>
            </>
          )
        }
      />
      {!isEmpty && (
        <div className={styles.bar}>
          <TabLinks
            variant="pills"
            label={t("library.states")}
            links={[undefined, ...states, ...(downloads.length > 0 || isKept ? ["kept" as const] : [])].map(
              (state: WorkState | "kept" | undefined) => {
                const { state: _, kept: __, ...rest } = search;
                return {
                  id: state ?? "all",
                  label: t(`library.${state ?? "all"}`),
                  active: state === (isKept ? "kept" : search.state),
                  link: (
                    <Link
                      to="/library"
                      search={state === "kept" ? { ...rest, kept: true } : state ? { ...rest, state } : rest}
                      replace
                      resetScroll={false}
                    />
                  ),
                };
              },
            )}
          />
          <span className={styles.filters}>
            <Button variant="outline" aria-expanded={isFiltering} onClick={() => setFiltering(!isFiltering)}>
              <SlidersHorizontal size="1.125rem" aria-hidden />
              {filters > 0 ? t("library.filtersCount", { count: filters }) : t("library.filters")}
            </Button>
          </span>
        </div>
      )}
      {!works || !isLoaded ? (
        <WorkGridPlaceholder label={t("library.loading")} />
      ) : isEmpty ? (
        <EmptyState
          icon={<LibraryBig size="2.5rem" aria-hidden />}
          title={t("home.emptyTitle")}
          text={t("home.emptyText")}
        />
      ) : shown.length === 0 ? (
        <EmptyState
          icon={<LibraryBig size="2rem" aria-hidden />}
          title={t(filters > 0 ? "library.noMatch" : "library.noState")}
          text={t(filters > 0 ? "library.noMatchText" : "library.noStateText")}
          action={filters > 0 && <Button onClick={() => go(section)}>{t("library.clear")}</Button>}
        />
      ) : view === "table" ? (
        <Table works={shown} />
      ) : (
        <Shelf works={shown} view={view} grouped={preferences.groupedSeries ?? []} />
      )}
      {isFiltering && works && (
        <SidePanel
          inPage
          title={t("library.filters")}
          closeLabel={t("actions.close")}
          onClose={() => setFiltering(false)}
        >
          <FilterForm
            works={works}
            filter={filter}
            onChange={(next) => go({ ...section, ...searchOf(next) })}
          />
          <div className={styles.panelActions}>
            <Button block disabled={filters === 0} onClick={() => setNewList(true)}>
              {t("library.saveAsList")}
            </Button>
            <Button block variant="ghost" disabled={filters === 0} onClick={() => go(section)}>
              {t("library.clear")}
            </Button>
          </div>
        </SidePanel>
      )}
      {newList && works && (
        <ListEditor
          works={works}
          rules={search.state ? { ...filter, states: [search.state] } : filter}
          onClose={() => setNewList(false)}
          onSaved={(id) => void navigate({ to: "/lists/$listId", params: { listId: id } })}
        />
      )}
    </div>
  );
}

function Shelf({
  works,
  view,
  grouped,
}: {
  works: WorkSummary[];
  view: "grid" | "list";
  grouped: readonly string[];
}) {
  const { t } = useTranslation();
  const entries = useMemo(() => groupSeries(works, grouped), [works, grouped]);
  const { shown, end } = useGrowing(entries.length);
  const visible = entries.slice(0, shown);
  return (
    <>
      {view === "grid" ? (
        <WorkGrid items={visible.map((entry) => shelfItem(entry, t))} />
      ) : (
        <WorkRows
          items={visible.map((entry) => ({
            ...shelfItem(entry, t),
            aside:
              entry.type === "work" ? (
                <>
                  <span className={styles.time}>{readingTime(entry.work, t)}</span>
                  <WorkMenu work={entry.work} className={iconButtonClass()} />
                </>
              ) : undefined,
          }))}
        />
      )}
      <div ref={end} />
    </>
  );
}

function Table({ works }: { works: WorkSummary[] }) {
  const { t, i18n } = useTranslation();
  const { save, setState, markRead } = useWorkActions();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const { shown, end } = useGrowing(works.length);
  // What a filter has taken away is not chosen any more: nothing changes out of sight.
  const chosen = works.filter(({ id }) => selected.has(id));
  const clear = () => setSelected(new Set());
  const after = (change: Promise<boolean>) => void change.then((isDone) => isDone && clear());
  return (
    <>
      {chosen.length > 0 && (
        <SelectionActions text={t("library.selected", { count: chosen.length })}>
          <Button variant="ghost" onClick={() => save(chosen)}>
            <BookmarkPlus size="1.125rem" aria-hidden />
            {t("actions.save")}
          </Button>
          <Menu
            label={t("library.changeState")}
            look="ghost"
            items={[
              {
                id: "resume",
                label: t("actions.resume"),
                icon: <CirclePlay size="1.125rem" aria-hidden />,
                onSelect: () => after(setState(chosen, null)),
              },
              {
                id: "pause",
                label: t("actions.pause"),
                icon: <Pause size="1.125rem" aria-hidden />,
                onSelect: () => after(setState(chosen, "paused")),
              },
              {
                id: "drop",
                label: t("actions.drop"),
                icon: <CircleX size="1.125rem" aria-hidden />,
                onSelect: () => after(setState(chosen, "dropped")),
              },
            ]}
          >
            <CircleDot size="1.125rem" aria-hidden />
            {t("library.changeState")}
          </Menu>
          <Button variant="ghost" onClick={() => after(markRead(chosen))}>
            <CheckCheck size="1.125rem" aria-hidden />
            {t("work.markRead")}
          </Button>
          <IconButton label={t("library.unselect")} onClick={clear}>
            <X size="1.25rem" aria-hidden />
          </IconButton>
        </SelectionActions>
      )}
      <WorkTable
        caption={t("library.tableCaption")}
        headings={{
          work: t("library.work"),
          kind: t("library.kind"),
          state: t("library.state"),
          progress: t("library.progressColumn"),
          lastRead: t("library.lastRead"),
          menu: t("library.menuColumn"),
        }}
        selectAllLabel={t("library.selectAll")}
        allSelected={chosen.length === works.length}
        someSelected={chosen.length > 0}
        onSelectAll={(isAll) => setSelected(new Set(isAll ? works.map(({ id }) => id) : []))}
        onSelect={(id, isSelected) =>
          setSelected((before) => {
            const next = new Set(before);
            if (isSelected) next.add(id);
            else next.delete(id);
            return next;
          })
        }
        rows={works.slice(0, shown).map((work) => {
          const { title, cover } = workItem(work, t);
          return {
            id: work.id,
            title,
            cover: { ...cover, ...coverOf(work) },
            authors: work.authors.join(", "),
            link: workLink(work),
            kind: kindText(t, work.kind),
            state: { label: t(`state.${work.state}`), tone: stateTones[work.state] },
            progress: progressOfWork(work),
            percent: t("reader.percent", { percent: percentOf(progressOfWork(work)) }),
            lastRead: work.reading
              ? formatTimeAgo(new Date(work.reading.readAt), i18n.language, t)
              : t("library.never"),
            selected: selected.has(work.id),
            selectLabel: t("library.select", { title }),
            menu: <WorkMenu work={work} className={iconButtonClass()} />,
          };
        })}
      />
      <div ref={end} />
    </>
  );
}
