import type { List, WorkSummary } from "@app/api-contract";
import { formatReadingTime } from "@app/i18n";
import {
  Button,
  Checkbox,
  Dialog,
  EmptyState,
  IconButton,
  iconButtonClass,
  Menu,
  PageHeader,
  ReorderList,
  SearchField,
  WorkRow,
  WorkRows,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Ellipsis, ListPlus, Pencil, Plus, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, queries, queryClient, refreshLists } from "../api.ts";
import { isBuiltIn, searchWorks, sortWorks, worksOfList } from "../connectors/catalogue.ts";
import { readingTime } from "../connectors/library.ts";
import { ListEditor } from "../library/list-editor.tsx";
import { builtInOf, builtInRow, isManual, totalMinutes } from "../library/lists.tsx";
import { useGrowing } from "../library/use-growing.ts";
import { useWorkActions, WorkMenu } from "../library/work-actions.tsx";
import { workItem } from "../library/work-items.tsx";
import styles from "./list.module.css";
import { Problem, problemCode } from "./problem.tsx";
import screen from "./screens.module.css";

export function ListScreen({ listId }: { listId: string }) {
  const { t } = useTranslation();
  const works = useQuery(queries.works);
  const lists = useQuery(queries.lists);
  const error = works.error ?? lists.error;
  if (!works.data || !lists.data) {
    if (!error) return null;
    const retry = () => void Promise.all([works.refetch(), lists.refetch()]);
    return <Problem code={problemCode(error)} onRetry={retry} />;
  }
  const back = { label: t("nav.back"), link: <Link to="/lists" /> };
  if (isBuiltIn(listId)) {
    const inside = builtInOf(listId, works.data);
    const { title, detail } = builtInRow(listId, t);
    return (
      <div className={screen.page}>
        <PageHeader title={title} text={detail} back={back} />
        <Automatic works={inside} />
      </div>
    );
  }
  const list = lists.data.find(({ id }) => id === listId);
  return list ? <OwnList list={list} works={works.data} back={back} /> : <Problem code="notFound" />;
}

function OwnList({
  list,
  works,
  back,
}: {
  list: List;
  works: WorkSummary[];
  back: Parameters<typeof PageHeader>[0]["back"] & {};
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { run } = useWorkActions();
  const [dialog, setDialog] = useState<"add" | "edit" | "delete" | null>(null);
  const inside = useMemo(() => worksOfList(list, works), [list, works]);
  const close = () => setDialog(null);
  const setWorks = (workIds: string[]) => {
    // It is seen at once, and the server has the last word.
    queryClient.setQueryData(queries.lists.queryKey, (before) =>
      before?.map((item) => (item.id === list.id ? { ...item, workIds } : item)),
    );
    void run(() => api.setListWorks(list.id, workIds), refreshLists).then((isDone) => {
      if (!isDone) void refreshLists();
    });
  };
  const move = (id: string, to: number) => {
    const ids = inside.map((work) => work.id).filter((other) => other !== id);
    setWorks(ids.toSpliced(to, 0, id));
  };

  return (
    <div className={screen.page}>
      <PageHeader
        title={list.name}
        text={
          inside.length > 0 &&
          t("lists.summary", {
            works: t("library.works", { count: inside.length }),
            time: formatReadingTime(totalMinutes(inside), t),
          })
        }
        back={back}
        actions={
          <>
            {isManual(list) && (
              <Button iconOnPhone onClick={() => setDialog("add")}>
                <Plus size="1.25rem" aria-hidden />
                <span>{t("lists.addWorks")}</span>
              </Button>
            )}
            <Menu
              label={t("lists.options")}
              className={iconButtonClass("filled")}
              items={[
                {
                  id: "edit",
                  label: t(isManual(list) ? "lists.rename" : "lists.edit"),
                  icon: <Pencil size="1.125rem" aria-hidden />,
                  onSelect: () => setDialog("edit"),
                },
                "separator",
                {
                  id: "delete",
                  label: t("lists.delete"),
                  icon: <Trash2 size="1.125rem" aria-hidden />,
                  danger: true,
                  onSelect: () => setDialog("delete"),
                },
              ]}
            >
              <Ellipsis size="1.25rem" aria-hidden />
            </Menu>
          </>
        }
      />
      {!isManual(list) ? (
        <Automatic works={inside} />
      ) : inside.length === 0 ? (
        <EmptyState
          icon={<ListPlus size="2rem" aria-hidden />}
          title={t("lists.emptyList")}
          text={t("lists.emptyListText")}
          action={<Button onClick={() => setDialog("add")}>{t("lists.addWorks")}</Button>}
        />
      ) : (
        <ReorderList
          items={inside.map((work) => {
            const { id, stacked: _, ...item } = workItem(work, t);
            return {
              id,
              name: work.title,
              content: (
                <WorkRow
                  {...item}
                  aside={
                    <>
                      <span className={styles.time}>{readingTime(work, t)}</span>
                      <IconButton
                        label={t("lists.remove", { title: work.title })}
                        onClick={() => setWorks(list.workIds.filter((other) => other !== id))}
                      >
                        <X size="1.25rem" aria-hidden />
                      </IconButton>
                    </>
                  }
                />
              ),
            };
          })}
          labels={{
            handle: (title) => t("lists.handle", { title }),
            moved: (title, place, total) => t("lists.moved", { title, place, total }),
          }}
          onMove={move}
        />
      )}
      {dialog === "add" && <AddWorks list={list} works={works} onChange={setWorks} onClose={close} />}
      {dialog === "edit" && <ListEditor works={works} list={list} onClose={close} />}
      {dialog === "delete" && (
        <Dialog
          title={t("lists.deleteTitle", { name: list.name })}
          text={t("lists.deleteText")}
          onClose={close}
          actions={
            <>
              <Button variant="ghost" onClick={close}>
                {t("actions.cancel")}
              </Button>
              <Button
                variant="danger"
                onClick={async () => {
                  close();
                  if (
                    !(await run(
                      () => api.deleteList(list.id),
                      async () => undefined,
                    ))
                  )
                    return;
                  await navigate({ to: "/lists", replace: true });
                  await refreshLists();
                }}
              >
                {t("lists.delete")}
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}

function Automatic({ works }: { works: WorkSummary[] }) {
  const { t, i18n } = useTranslation();
  const sorted = useMemo(() => sortWorks(works, "recent", i18n.language), [works, i18n.language]);
  const { shown, end } = useGrowing(sorted.length);
  if (sorted.length === 0)
    return (
      <EmptyState
        icon={<ListPlus size="2rem" aria-hidden />}
        title={t("lists.emptyAuto")}
        text={t("lists.emptyAutoText")}
      />
    );
  return (
    <>
      <WorkRows
        items={sorted.slice(0, shown).map((work) => ({
          ...workItem(work, t),
          aside: (
            <>
              <span className={styles.time}>{readingTime(work, t)}</span>
              <WorkMenu work={work} className={iconButtonClass()} />
            </>
          ),
        }))}
      />
      <div ref={end} />
    </>
  );
}

const FOUND = 50;

function AddWorks({
  list,
  works,
  onChange,
  onClose,
}: {
  list: List;
  works: WorkSummary[];
  onChange: (ids: string[]) => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState("");
  const found = useMemo(
    () =>
      query.trim()
        ? searchWorks(works, query).map(({ work }) => work)
        : sortWorks(works, "recent", i18n.language),
    [works, query, i18n.language],
  );
  return (
    <Dialog
      title={t("lists.addTitle", { name: list.name })}
      onClose={onClose}
      actions={
        <Button variant="primary" onClick={onClose}>
          {t("actions.done")}
        </Button>
      }
    >
      <SearchField label={t("lists.find")} value={query} onChange={setQuery} />
      {found.length === 0 ? (
        <p className={styles.nothing}>{t("lists.nothing")}</p>
      ) : (
        <ul className={styles.found}>
          {found.slice(0, FOUND).map((work) => (
            <li key={work.id}>
              <Checkbox
                checked={list.workIds.includes(work.id)}
                onChange={(isIn) =>
                  onChange(isIn ? [...list.workIds, work.id] : list.workIds.filter((id) => id !== work.id))
                }
              >
                <span className={styles.name}>
                  <strong>{work.title}</strong>
                  <span>{workItem(work, t).meta}</span>
                </span>
              </Checkbox>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
