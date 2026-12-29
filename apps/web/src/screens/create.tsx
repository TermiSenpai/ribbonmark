import type { Creation, ImportState } from "@app/api-contract";
import { formatTimeAgo } from "@app/i18n";
import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  IconButton,
  iconButtonClass,
  ListRows,
  Menu,
  type MenuItem,
  OptionCards,
  PageHeader,
  Panel,
  ProgressBar,
  WorkRows,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  BookOpen,
  CircleAlert,
  CircleCheck,
  Ellipsis,
  FileDown,
  FileUp,
  FolderSync,
  Globe,
  ListChecks,
  LoaderCircle,
  type LucideIcon,
  PenLine,
  Send,
  SquarePen,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAccount } from "../account/session.ts";
import { api, isWorking, queries, refreshCreations, refreshImports } from "../api.ts";
import { creationState, wordsText } from "../connectors/creations.ts";
import { importName, importText } from "../connectors/imports.ts";
import { coverOf } from "../connectors/library.ts";
import { forgetSender } from "../importing/senders.ts";
import { forgetReview } from "../importing/use-review.ts";
import { NewWork } from "../library/new-work.tsx";
import { useWorkActions } from "../library/work-actions.tsx";
import { workLink } from "../library/work-items.tsx";
import { Problem, problemCode } from "./problem.tsx";
import styles from "./screens.module.css";

const DRAFTS = 5;
const IMPORTS = 5;

/** Where works come in: written here or from what there already is. */
export function CreateScreen() {
  const { t, i18n } = useTranslation();
  const { canAdminister } = useAccount();
  const { data: creations, error, refetch } = useQuery(queries.creations);
  const { data: catalogs = [] } = useQuery(queries.catalogs);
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
            <Trash2 size="1.125rem" aria-hidden />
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
            id: "import",
            icon: <FileDown aria-hidden />,
            title: t("create.import"),
            text: t("create.importText"),
            link: <Link to="/create/import" />,
          },
          ...(canAdminister || catalogs.length > 0
            ? [
                {
                  id: "catalog",
                  icon: <Globe aria-hidden />,
                  title: t("create.catalog"),
                  text: t("create.catalogText"),
                  link: <Link to="/create/catalogs" />,
                },
              ]
            : []),
          // The folders of the server are only for whoever looks after it.
          ...(canAdminister
            ? [
                {
                  id: "folder",
                  icon: <FolderSync aria-hidden />,
                  title: t("create.folder"),
                  text: t("create.folderText"),
                  link: <Link to="/create/folder" />,
                },
              ]
            : []),
        ]}
      />
      <RecentImports />
      {creations.length === 0 ? (
        <EmptyState
          icon={<PenLine size="2rem" aria-hidden />}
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
                meta: [
                  t("work.chapters", { count: creation.chapterCount }),
                  ...(creation.words > 0 ? [wordsText(creation.words, i18n.language, t)] : []),
                ].join(", "),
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

/** The ones that are not finished, and what came of the last ones. */
function RecentImports() {
  const { t, i18n } = useTranslation();
  const { run } = useWorkActions();
  const { data: imports = [] } = useQuery(queries.imports);
  const working = imports.filter(isWorking).length;
  // Something that was being saved is in the library now.
  const before = useRef(working);
  useEffect(() => {
    if (working < before.current) void refreshCreations();
    before.current = working;
  }, [working]);
  if (imports.length === 0) return null;
  return (
    <Panel title={t("create.recent")}>
      <ListRows
        rows={imports.slice(0, IMPORTS).map((item) => {
          const Icon = icons[item.state];
          const name = importName(item, t);
          return {
            id: item.id,
            icon: <Icon size="1.25rem" className={styles[item.state]} aria-hidden />,
            title: name,
            detail: importText(item, formatTimeAgo(new Date(item.updatedAt), i18n.language, t), t),
            link: <Link to="/create/import/$importId" params={{ importId: item.id }} />,
            aside: isWorking(item) ? (
              <span className={styles.importing}>
                <ProgressBar value={item.progress} label={name} />
              </span>
            ) : (
              <IconButton
                label={t("import.forget", { name })}
                onClick={() => void run(() => forgetImport(item.id), refreshImports)}
              >
                <X size="1.25rem" aria-hidden />
              </IconButton>
            ),
          };
        })}
      />
    </Panel>
  );
}

const icons: Record<ImportState, LucideIcon> = {
  receiving: FileUp,
  fetching: LoaderCircle,
  reading: LoaderCircle,
  ready: ListChecks,
  saving: LoaderCircle,
  done: CircleCheck,
  failed: CircleAlert,
};

async function forgetImport(id: string) {
  await api.deleteImport(id);
  forgetReview(id);
  forgetSender(id);
}

function CreationMenu({ creation }: { creation: Creation }) {
  const { t } = useTranslation();
  const { run, remove } = useWorkActions();
  const params = { workId: creation.id };
  const items: MenuItem[] = [
    {
      id: "write",
      label: t("actions.write"),
      icon: <PenLine size="1.125rem" aria-hidden />,
      link: <Link to="/write/$workId" params={params} />,
    },
    {
      id: "data",
      label: t("actions.editData"),
      icon: <SquarePen size="1.125rem" aria-hidden />,
      link: <Link to="/create/$workId" params={params} />,
    },
  ];
  if (creation.published > 0) {
    items.push({
      id: "see",
      label: t("actions.see"),
      icon: <BookOpen size="1.125rem" aria-hidden />,
      link: workLink(creation),
    });
  }
  if (creation.pending > 0) {
    items.push({
      id: "publish",
      label: t("write.publishAll", { count: creation.pending }),
      icon: <Send size="1.125rem" aria-hidden />,
      onSelect: () => void run(() => api.publishWork(creation.id), refreshCreations),
    });
  }
  items.push("separator", {
    id: "trash",
    label: t("actions.trash"),
    icon: <Trash2 size="1.125rem" aria-hidden />,
    danger: true,
    onSelect: () => remove({ ...creation, written: true }),
  });
  return (
    <Menu label={t("actions.menu", { title: creation.title })} className={iconButtonClass()} items={items}>
      <Ellipsis size="1.25rem" aria-hidden />
    </Menu>
  );
}
