import type { Creation } from "@app/api-contract";
import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  iconButtonClass,
  Menu,
  type MenuItem,
  OptionCards,
  PageHeader,
  Panel,
  WorkRows,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BookOpen, Ellipsis, FolderSync, PenLine, Send, SquarePen, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api, queries, refreshCreations } from "../api.ts";
import { creationState, wordsText } from "../connectors/creations.ts";
import { coverOf } from "../connectors/library.ts";
import { NewWork } from "../library/new-work.tsx";
import { useWorkActions } from "../library/work-actions.tsx";
import { workLink } from "../library/work-items.tsx";
import { Problem, problemCode } from "./problem.tsx";
import styles from "./screens.module.css";

const DRAFTS = 5;

/** Where works come in: written here or from what there already is. */
export function CreateScreen() {
  const { t, i18n } = useTranslation();
  const { data: creations, error, refetch } = useQuery(queries.creations);
  const [isWriting, setWriting] = useState(false);
  const [isWhole, setWhole] = useState(false);
  if (error && !creations) return <Problem code={problemCode(error)} onRetry={() => void refetch()} />;
  if (!creations) return null;
  const shown = isWhole ? creations : creations.slice(0, DRAFTS);

  return (
    <div className={styles.page}>
      <PageHeader
        title={t("create.title")}
        text={t("create.text")}
        back={{ label: t("nav.back"), link: <Link to="/more" /> }}
        actions={
          <ButtonLink variant="ghost" iconOnPhone link={<Link to="/trash" />}>
            <Trash2 size={18} aria-hidden />
            <span>{t("nav.trash")}</span>
          </ButtonLink>
        }
      />
      <OptionCards
        items={[
          {
            id: "write",
            icon: <PenLine aria-hidden />,
            title: t("create.write"),
            text: t("create.writeText"),
            onSelect: () => setWriting(true),
          },
          {
            id: "folder",
            icon: <FolderSync aria-hidden />,
            title: t("create.folder"),
            text: t("create.folderText"),
            link: <Link to="/create/folder" />,
          },
        ]}
      />
      {creations.length === 0 ? (
        <EmptyState
          icon={<PenLine size={32} aria-hidden />}
          title={t("create.emptyTitle")}
          text={t("create.emptyText")}
        />
      ) : (
        <Panel title={t("create.drafts")}>
          <WorkRows
            items={shown.map((creation) => {
              const state = creationState(creation, t);
              return {
                id: creation.id,
                title: creation.title,
                meta: t("create.summary", {
                  chapters: t("work.chapters", { count: creation.chapterCount }),
                  words: wordsText(creation.words, i18n.language, t),
                }),
                cover: coverOf(creation),
                link: <Link to="/write/$workId" params={{ workId: creation.id }} />,
                note: {
                  content: <Badge tone={state.tone}>{state.label}</Badge>,
                  short: t("create.short", {
                    chapters: t("work.chapters", { count: creation.chapterCount }),
                    state: state.label.toLocaleLowerCase(i18n.language),
                  }),
                },
                aside: <CreationMenu creation={creation} />,
              };
            })}
          />
          {shown.length < creations.length && (
            <div>
              <Button onClick={() => setWhole(true)}>
                {t("work.seeShort", { count: creations.length })}
              </Button>
            </div>
          )}
        </Panel>
      )}
      {isWriting && <NewWork onClose={() => setWriting(false)} />}
    </div>
  );
}

function CreationMenu({ creation }: { creation: Creation }) {
  const { t } = useTranslation();
  const { run, remove } = useWorkActions();
  const params = { workId: creation.id };
  const items: MenuItem[] = [
    {
      id: "write",
      label: t("actions.write"),
      icon: <PenLine size={18} aria-hidden />,
      link: <Link to="/write/$workId" params={params} />,
    },
    {
      id: "data",
      label: t("actions.editData"),
      icon: <SquarePen size={18} aria-hidden />,
      link: <Link to="/create/$workId" params={params} />,
    },
  ];
  if (creation.published > 0) {
    items.push({
      id: "see",
      label: t("actions.see"),
      icon: <BookOpen size={18} aria-hidden />,
      link: workLink(creation),
    });
  }
  if (creation.pending > 0) {
    items.push({
      id: "publish",
      label: t("write.publishAll", { count: creation.pending }),
      icon: <Send size={18} aria-hidden />,
      onSelect: () => void run(() => api.publishWork(creation.id), refreshCreations),
    });
  }
  items.push("separator", {
    id: "trash",
    label: t("actions.trash"),
    icon: <Trash2 size={18} aria-hidden />,
    danger: true,
    onSelect: () => remove({ ...creation, written: true }),
  });
  return (
    <Menu label={t("actions.menu", { title: creation.title })} className={iconButtonClass()} items={items}>
      <Ellipsis size={20} aria-hidden />
    </Menu>
  );
}
