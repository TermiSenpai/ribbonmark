import { TRASH_DAYS, type TrashItem } from "@app/api-contract";
import { Button, Dialog, EmptyState, IconButton, PageHeader, WorkRows } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Trash2, Undo2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api, queries, refreshCreations } from "../api.ts";
import { daysLeft, trashTitle, wordsText } from "../connectors/creations.ts";
import { coverOf } from "../connectors/library.ts";
import { useWorkActions } from "../library/work-actions.tsx";
import { Problem, problemCode } from "./problem.tsx";
import styles from "./screens.module.css";

/** Days from which it is worth a warning. */
const SOON = 7;

/** What was deleted, for a while. */
export function TrashScreen() {
  const { t, i18n } = useTranslation();
  const { run } = useWorkActions();
  const { data: items, error, refetch } = useQuery(queries.trash);
  const [asking, setAsking] = useState<TrashItem | "all" | null>(null);
  if (error && !items) return <Problem code={problemCode(error)} onRetry={() => void refetch()} />;
  if (!items) return null;
  const close = () => setAsking(null);

  const meta = (item: TrashItem) => {
    const chapters = t("work.chapters", { count: item.chapterCount });
    const words = wordsText(item.words, i18n.language, t);
    if (item.type === "chapter") return t("trash.chapter", { words });
    return item.linked ? t("trash.linked", { chapters }) : t("trash.work", { chapters, words });
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title={t("trash.title")}
        text={t("trash.text", { days: TRASH_DAYS })}
        back={{ label: t("nav.back"), link: <Link to="/more" /> }}
        actions={
          items.length > 0 && (
            <Button variant="danger" iconOnPhone onClick={() => setAsking("all")}>
              <Trash2 size="1.125rem" aria-hidden />
              <span>{t("trash.empty")}</span>
            </Button>
          )
        }
      />
      {items.length === 0 ? (
        <EmptyState
          icon={<Trash2 size="2rem" aria-hidden />}
          title={t("trash.nothing")}
          text={t("trash.nothingText")}
        />
      ) : (
        <WorkRows
          items={items.map((item) => {
            const title = trashTitle(item, t);
            const days = daysLeft(item);
            const left = days === 0 ? t("trash.today") : t("trash.left", { count: days });
            return {
              id: item.id,
              title,
              meta: meta(item),
              cover: coverOf({
                title: item.workTitle ?? item.title ?? "",
                authors: [],
                coverAssetId: item.coverAssetId,
              }),
              note: {
                content: <span className={days < SOON ? styles.soon : styles.days}>{left}</span>,
                short: left,
              },
              aside: (
                <>
                  <Button
                    iconOnPhone
                    aria-label={t("trash.restoreItem", { title })}
                    onClick={() => void run(() => api.restore(item.type, item.id), refreshCreations)}
                  >
                    <Undo2 size="1.125rem" aria-hidden />
                    <span>{t("trash.restore")}</span>
                  </Button>
                  <IconButton label={t("trash.delete", { title })} onClick={() => setAsking(item)}>
                    <Trash2 size="1.25rem" aria-hidden />
                  </IconButton>
                </>
              ),
            };
          })}
        />
      )}
      {asking && (
        <Dialog
          title={
            asking === "all"
              ? t("trash.emptyTitle")
              : t("trash.deleteTitle", { title: trashTitle(asking, t) })
          }
          text={t(asking === "all" ? "trash.emptyText" : "trash.deleteText")}
          onClose={close}
          actions={
            <>
              <Button variant="ghost" onClick={close}>
                {t("actions.cancel")}
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  close();
                  void run(
                    () => (asking === "all" ? api.emptyTrash() : api.deleteForever(asking.type, asking.id)),
                    refreshCreations,
                  );
                }}
              >
                {t(asking === "all" ? "trash.empty" : "trash.deleteConfirm")}
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}
