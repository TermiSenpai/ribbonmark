import { Button, EmptyState, ListCards, ListRows, PageHeader, Panel } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ListPlus, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { queries } from "../api.ts";
import { type BuiltInList, builtInLists, worksOfList } from "../connectors/catalogue.ts";
import { coverOf } from "../connectors/library.ts";
import { ListEditor } from "../library/list-editor.tsx";
import { builtInOf, builtInRow, isManual } from "../library/lists.tsx";
import { Problem, problemCode } from "./problem.tsx";
import styles from "./screens.module.css";

export function ListsScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const works = useQuery(queries.works);
  const lists = useQuery(queries.lists);
  const [isCreating, setCreating] = useState(false);
  const error = works.error ?? lists.error;
  if (error && !(works.data && lists.data)) {
    const retry = () => void Promise.all([works.refetch(), lists.refetch()]);
    return <Problem code={problemCode(error)} onRetry={retry} />;
  }
  if (!works.data || !lists.data) return null;
  const { data: all } = works;

  return (
    <div className={styles.page}>
      <PageHeader
        title={t("lists.title")}
        text={t("lists.text")}
        back={{ label: t("nav.back"), link: <Link to="/more" /> }}
        actions={
          <Button iconOnPhone onClick={() => setCreating(true)}>
            <Plus size="1.25rem" aria-hidden />
            <span>{t("lists.new")}</span>
          </Button>
        }
      />
      {lists.data.length > 0 ? (
        <ListCards
          lists={lists.data.map((list) => {
            const inside = worksOfList(list, all);
            return {
              id: list.id,
              name: list.name,
              meta: `${t("library.works", { count: inside.length })}, ${t(isManual(list) ? "lists.manual" : "lists.auto")}`,
              badge: isManual(list) ? undefined : t("lists.autoBadge"),
              covers: inside.slice(0, 3).map(coverOf),
              link: <Link to="/lists/$listId" params={{ listId: list.id }} />,
            };
          })}
        />
      ) : (
        <EmptyState
          icon={<ListPlus size="2rem" aria-hidden />}
          title={t("lists.empty")}
          text={t("lists.emptyText")}
        />
      )}
      <Panel title={t("lists.automatic")}>
        <ListRows
          rows={(Object.keys(builtInLists) as BuiltInList[]).map((id) => ({
            id,
            ...builtInRow(id, t),
            aside: t("library.works", { count: builtInOf(id, all).length }),
            link: <Link to="/lists/$listId" params={{ listId: id }} />,
          }))}
        />
      </Panel>
      {isCreating && (
        <ListEditor
          works={all}
          onClose={() => setCreating(false)}
          onSaved={(listId) => void navigate({ to: "/lists/$listId", params: { listId } })}
        />
      )}
    </div>
  );
}
