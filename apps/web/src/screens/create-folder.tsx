import type { FolderPreview } from "@app/api-contract";
import { Button, ButtonLink, cx, Dialog, EmptyState, ListRows, PageHeader, Panel, TextField } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Folder, FolderCheck, FolderOpen, FolderSync, FolderUp, FolderX } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, queries, queryClient, refreshCreations } from "../api.ts";
import { wordsText } from "../connectors/creations.ts";
import { warningText } from "../i18n.ts";
import { LibraryField } from "../library/library-field.tsx";
import { useWorkActions } from "../library/work-actions.tsx";
import { workLink } from "../library/work-items.tsx";
import styles from "./create-folder.module.css";
import { problemCode } from "./problem.tsx";
import screens from "./screens.module.css";

/** Adds a work that is written in a folder, after seeing what is in it. */
export function CreateFolderScreen({ path }: { path: string | undefined }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [typed, setTyped] = useState(path ?? "");
  const folders = useQuery(queries.folders(path));
  const here = folders.data?.path;
  // What was typed may be another way to write the same place.
  useEffect(() => setTyped(here ?? path ?? ""), [here, path]);

  const open = (next: string | null) =>
    void navigate({ to: "/create/folder", search: next ? { path: next } : {} });
  const isWrong = folders.error !== null && problemCode(folders.error) === "folder.notFound";
  const chaptersIn = (count: number) => (count === 0 ? t("folder.none") : t("work.chapters", { count }));

  return (
    <div className={screens.page}>
      <PageHeader
        title={t("folder.title")}
        text={t("folder.text")}
        back={{ label: t("nav.back"), link: <Link to="/create" /> }}
      />
      <div className={styles.columns}>
        <section className={styles.card} aria-label={t("folder.path")}>
          <form
            className={styles.path}
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              if (typed.trim() === (path ?? "")) void folders.refetch();
              else open(typed.trim());
            }}
          >
            <TextField
              label={t("folder.path")}
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
              value={typed}
              error={isWrong ? t("folder.notFound") : undefined}
              hint={path === undefined ? t("folder.start") : undefined}
              onChange={setTyped}
            />
            <Button type="submit">{t("folder.go")}</Button>
          </form>
          {folders.data && (
            <>
              <ListRows
                rows={[
                  ...(folders.data.path !== null
                    ? [
                        {
                          id: "..",
                          icon: <FolderUp size="1.25rem" aria-hidden />,
                          title: folders.data.parent ? nameOf(folders.data.parent) : t("folder.disks"),
                          detail: t("folder.parent"),
                          onSelect: () => open(folders.data.parent),
                        },
                      ]
                    : []),
                  ...folders.data.folders.map((folder) => ({
                    id: folder.path,
                    icon: <Folder size="1.25rem" aria-hidden />,
                    title: folder.name,
                    detail: folders.data.path === null ? undefined : chaptersIn(folder.chapters),
                    onSelect: () => open(folder.path),
                  })),
                ]}
              />
              {folders.data.path !== null && folders.data.folders.length === 0 && (
                <p className={styles.muted}>{t("folder.noFolders")}</p>
              )}
            </>
          )}
        </section>
        {path === undefined || isWrong ? (
          <EmptyState
            icon={<FolderSync size="2rem" aria-hidden />}
            title={t("folder.choose")}
            text={t("folder.chooseText")}
          />
        ) : (
          <Preview path={here ?? path} />
        )}
      </div>
      <WatchedFolders />
    </div>
  );
}

const nameOf = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

function Preview({ path }: { path: string }) {
  const { t } = useTranslation();
  const { data, error, isPending } = useQuery(queries.folderPreview(path));
  if (isPending) {
    return (
      <p className={cx(styles.card, styles.muted)} role="status">
        {t("folder.looking")}
      </p>
    );
  }
  if (error) {
    return (
      <EmptyState
        icon={<FolderOpen size="2rem" aria-hidden />}
        title={t("folder.noChapters")}
        text={problemCode(error) === "network" ? t("error.network") : t("folder.noChaptersText")}
      />
    );
  }
  return <Found found={data} />;
}

const WARNINGS = 6;

function Found({ found }: { found: FolderPreview }) {
  const { t, i18n } = useTranslation();
  const { run } = useWorkActions();
  const navigate = useNavigate();
  const [libraryId, setLibraryId] = useState<string>();
  const [isBusy, setBusy] = useState(false);

  const add = async () => {
    setBusy(true);
    let added: string[] = [];
    const isDone = await run(async () => {
      added = (await api.linkFolder(found.path, libraryId)).workIds;
    }, refreshCreations);
    setBusy(false);
    if (!isDone) return;
    const [only] = added;
    if (only && added.length === 1) {
      void navigate({ to: "/works/$workId", params: { workId: only } });
      return;
    }
    void queryClient.invalidateQueries({ queryKey: queries.watchedFolders.queryKey });
    void navigate({ to: "/library", search: { sort: "added" } });
  };

  if (found.type === "shelf") {
    const pending = found.works.filter((work) => !work.linked);
    return (
      <section className={styles.card}>
        <div>
          <h2>{t("folder.shelf", { count: found.works.length })}</h2>
          <p className={styles.muted}>{t("folder.shelfText")}</p>
        </div>
        <ListRows
          rows={found.works.map((work) => ({
            id: work.path,
            icon: work.linked ? (
              <FolderCheck size="1.25rem" aria-hidden />
            ) : (
              <Folder size="1.25rem" aria-hidden />
            ),
            title: work.title,
            detail: work.linked ? t("folder.already") : t("work.chapters", { count: work.chapters }),
          }))}
        />
        {pending.length > 0 && (
          <div className={styles.add}>
            <LibraryField value={libraryId} onChange={setLibraryId} />
            <Button variant="primary" disabled={isBusy} onClick={add}>
              {t("folder.addMany", { count: pending.length })}
            </Button>
          </div>
        )}
      </section>
    );
  }
  const { warnings } = found;
  return (
    <section className={styles.card}>
      <div>
        <h2>{found.title}</h2>
        <p className={styles.muted}>
          {[
            found.authors.join(", "),
            t("create.summary", {
              chapters: t("work.chapters", { count: found.chapters }),
              words: wordsText(found.words, i18n.language, t),
            }),
          ]
            .filter(Boolean)
            .join(". ")}
        </p>
      </div>
      {warnings.length > 0 && (
        <div>
          <h3>{t("folder.warnings", { count: warnings.length })}</h3>
          <ul className={styles.warnings}>
            {warnings.slice(0, WARNINGS).map((warning) => {
              const text = warningText(t, warning);
              return <li key={text}>{text}</li>;
            })}
            {warnings.length > WARNINGS && <li>{t("folder.more", { count: warnings.length - WARNINGS })}</li>}
          </ul>
        </div>
      )}
      <p className={styles.muted}>{t(found.linked ? "folder.already" : "folder.soon")}</p>
      <div>
        {found.linked ? (
          <LinkedWork title={found.title} />
        ) : (
          <Button variant="primary" disabled={isBusy} onClick={add}>
            {t("folder.add")}
          </Button>
        )}
      </div>
    </section>
  );
}

function LinkedWork({ title }: { title: string }) {
  const { t } = useTranslation();
  const { data: works } = useQuery(queries.works);
  const work = works?.find((item) => !item.written && item.title === title);
  return work ? <ButtonLink link={workLink(work)}>{t("actions.see")}</ButtonLink> : null;
}

/** The folders with a work in each of theirs, whose new works are added by themselves. */
function WatchedFolders() {
  const { t } = useTranslation();
  const { run } = useWorkActions();
  const { data } = useQuery(queries.watchedFolders);
  const watched = data?.filter(({ title }) => title === null);
  const [stopping, setStopping] = useState<string | null>(null);
  if (!watched || watched.length === 0) return null;
  const close = () => setStopping(null);
  return (
    <Panel title={t("folder.watched")}>
      <ListRows
        rows={watched.map((folder) => ({
          id: folder.id,
          icon: folder.available ? (
            <FolderSync size="1.25rem" aria-hidden />
          ) : (
            <FolderX size="1.25rem" aria-hidden />
          ),
          title: folder.path,
          detail: folder.available ? t("library.works", { count: folder.works }) : t("folder.missing"),
          aside: (
            <Button variant="ghost" onClick={() => setStopping(folder.id)}>
              {t("folder.stop")}
            </Button>
          ),
        }))}
      />
      {stopping && (
        <Dialog
          title={t("folder.stopTitle")}
          text={t("folder.stopText")}
          onClose={close}
          actions={
            <>
              <Button variant="ghost" onClick={close}>
                {t("actions.cancel")}
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  close();
                  void run(
                    () => api.stopWatchingFolder(stopping),
                    () => queryClient.invalidateQueries({ queryKey: queries.watchedFolders.queryKey }),
                  );
                }}
              >
                {t("folder.stop")}
              </Button>
            </>
          }
        />
      )}
    </Panel>
  );
}
