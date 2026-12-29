import type { WorkSummary } from "@app/api-contract";
import { wantsLessMotion } from "@app/reader";
import {
  ButtonLink,
  Carousel,
  ChipGroup,
  ContinueList,
  cx,
  EmptyState,
  FeaturedWork,
  IconButton,
  MoreLink,
  Panel,
  StoryCards,
  UpdateGrid,
  WorkGrid,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BookmarkPlus, CloudOff, LibraryBig } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAccount } from "../account/session.ts";
import { queries, usePreferences } from "../api.ts";
import { featuredOf, mediaKinds, sortWorks, updatesByDay } from "../connectors/catalogue.ts";
import { downloadLine } from "../connectors/downloads.ts";
import {
  countsOf,
  coverOf,
  lastReadText,
  mediaTotal,
  progressOf,
  readAction,
  workLine,
  workMeta,
} from "../connectors/library.ts";
import { kindText } from "../i18n.ts";
import { ReadButton, useWorkActions } from "../library/work-actions.tsx";
import { chapterLink, updateItem, workItem, workLink } from "../library/work-items.tsx";
import { useDownloads, useIsAway, useOnline } from "../offline/use-offline.ts";
import { Problem, problemCode } from "./problem.tsx";
import styles from "./screens.module.css";

const CONTINUE = 4;
const UPDATES = 14;
const RECENT = 16;
const ALL_KINDS = "";
const TURN_EVERY_MS = 8000;

export function HomeScreen() {
  const { t, i18n } = useTranslation();
  const account = useAccount();
  const { data: works, error, refetch } = useQuery(queries.works);
  const { preferences, isLoaded } = usePreferences();
  const isAway = useIsAway();
  const featured = useMemo(() => featuredOf(works ?? []), [works]);
  if (error && !works) return <Problem code={problemCode(error)} onRetry={() => void refetch()} />;
  if (!works || !isLoaded) return null;
  if (works.length === 0) {
    return (
      <EmptyState
        icon={<LibraryBig size="2.5rem" aria-hidden />}
        title={t("home.emptyTitle")}
        text={t(account.canEdit ? "home.emptyText" : "home.emptyReaderText")}
        action={
          account.canEdit && (
            <ButtonLink variant="primary" link={<Link to="/create" />}>
              {t("nav.addWork")}
            </ButtonLink>
          )
        }
      />
    );
  }
  if (isAway) return <Kept works={works} />;
  const started = sortWorks(works, "recent", i18n.language)
    .filter((work) => work.state === "reading" && work.next)
    .slice(0, CONTINUE);
  const recent = sortWorks(works, "added", i18n.language)
    .filter((work) => work.state === "pending")
    .slice(0, RECENT);

  const { showsCarousel = true, turnsCarousel = false } = preferences;
  return (
    <div className={styles.home}>
      <div className={cx(styles.lead, showsCarousel && started.length > 0 && styles.withSide)}>
        {showsCarousel && (
          <Carousel
            auto={
              turnsCarousel && !wantsLessMotion()
                ? { everyMs: TURN_EVERY_MS, pause: t("home.pauseCarousel"), play: t("home.playCarousel") }
                : undefined
            }
            label={t("home.featured")}
            items={featured.map((work, index) => ({
              id: work.id,
              name: work.title,
              content: <Featured work={work} secondary={index > 0} />,
            }))}
            labels={{
              carousel: t("home.carousel"),
              slide: t("home.slide"),
              place: (number, total) => t("home.place", { number, total }),
              previous: t("home.previous"),
              next: t("home.next"),
            }}
          />
        )}
        {started.length > 0 && (
          <Panel title={t("home.continue")}>
            <ContinueList
              items={started.map((work) => ({
                id: work.id,
                title: work.title,
                meta: lastReadText(work.reading!.readAt, work.next!.number, i18n.language, t),
                progress: progressOf(work, t)?.value ?? 0,
                progressLabel: t("work.progress"),
                cover: coverOf(work),
                link: chapterLink(work.next!.id),
              }))}
            />
          </Panel>
        )}
      </div>
      <NewChapters works={works} seenAt={preferences.updatesSeenAt} />
      <WithMedia works={works} />
      {recent.length > 1 && (
        <Panel
          title={t("home.recent")}
          action={
            <MoreLink link={<Link to="/library" search={{ state: "pending", sort: "added" }} />}>
              {t("home.seeAll")}
            </MoreLink>
          }
        >
          <WorkGrid items={recent.map((work) => workItem(work, t))} oneRow />
        </Panel>
      )}
    </div>
  );
}

/** Without connection, only what can be opened. */
function Kept({ works }: { works: WorkSummary[] }) {
  const { t, i18n } = useTranslation();
  const list = useDownloads();
  const isOnline = useOnline();
  const kept = sortWorks(works, "recent", i18n.language).flatMap((work) => {
    const download = list.find(({ workId, done }) => workId === work.id && done > 0);
    return download ? [{ ...workItem(work, t), meta: downloadLine(download, undefined, isOnline, t) }] : [];
  });
  if (kept.length === 0)
    return (
      <EmptyState
        icon={<CloudOff size="2.5rem" aria-hidden />}
        title={t("offline.nothing")}
        text={t("offline.nothingText")}
      />
    );
  return (
    <div className={styles.home}>
      <Panel
        title={t("offline.available")}
        action={<MoreLink link={<Link to="/downloads" />}>{t("offline.seeDownloads")}</MoreLink>}
      >
        <WorkGrid size="lg" items={kept} />
      </Panel>
    </div>
  );
}

function Featured({ work, secondary }: { work: WorkSummary; secondary: boolean }) {
  const { t } = useTranslation();
  const { save } = useWorkActions();
  const action = readAction(work, t);
  return (
    <FeaturedWork
      title={work.title}
      synopsis={work.synopsis}
      meta={workMeta(work, t)}
      cover={coverOf(work)}
      secondary={secondary}
      actions={
        <>
          {action && work.reading ? (
            <ReadButton work={work} action={action} />
          ) : (
            // The first time goes through the front page, with the synopsis and the content warnings.
            <ButtonLink variant="primary" size="lg" link={workLink(work)}>
              {action?.label ?? t("work.details")}
            </ButtonLink>
          )}
          {work.reading ? (
            <ButtonLink variant="secondary" size="lg" link={workLink(work)}>
              {t("work.details")}
            </ButtonLink>
          ) : (
            <IconButton tone="filled" label={t("actions.save")} onClick={() => save([work])}>
              <BookmarkPlus size="1.25rem" aria-hidden />
            </IconButton>
          )}
        </>
      }
    />
  );
}

function NewChapters({ works, seenAt }: { works: WorkSummary[]; seenAt: string | undefined }) {
  const { t, i18n } = useTranslation();
  const [chosen, setKind] = useState(ALL_KINDS);
  const updates = useMemo(
    () => updatesByDay(works, seenAt, new Date()).flatMap(({ items }) => items.filter(({ isNew }) => isNew)),
    [works, seenAt],
  );
  if (updates.length === 0) return null;
  const kinds = [...new Set(updates.map(({ work }) => work.kind))];
  const kind = kinds.includes(chosen) ? chosen : ALL_KINDS;
  const shown = updates.filter(({ work }) => kind === ALL_KINDS || work.kind === kind);
  return (
    <Panel
      title={t("home.newChapters")}
      action={
        <>
          {kinds.length > 1 && (
            <ChipGroup
              hideLabel
              label={t("home.kinds")}
              options={[
                { value: ALL_KINDS, label: t("home.allKinds") },
                ...kinds.map((value) => ({ value, label: kindText(t, value) })),
              ]}
              value={kind}
              onChange={setKind}
            />
          )}
          <MoreLink link={<Link to="/updates" />}>{t("home.seeUpdates")}</MoreLink>
        </>
      }
    >
      <UpdateGrid
        rows={2}
        items={shown.slice(0, UPDATES).map((update) => updateItem(update, i18n.language, t))}
      />
    </Panel>
  );
}

/** Works to come into through what they have besides text. */
function WithMedia({ works }: { works: WorkSummary[] }) {
  const { t } = useTranslation();
  const chosen = useMemo(
    () =>
      works
        .filter(({ media, state }) => mediaTotal(media) > 0 && state !== "finished" && state !== "dropped")
        .sort((a, b) => kindsOfMedia(b) - kindsOfMedia(a) || mediaTotal(b.media) - mediaTotal(a.media))
        .slice(0, 3),
    [works],
  );
  const [lead] = chosen;
  const { data: detail } = useQuery({ ...queries.work(lead?.id ?? ""), enabled: chosen.length > 1 });
  if (chosen.length < 2) return null;
  return (
    <Panel
      title={t("home.withMedia")}
      action={
        <MoreLink link={<Link to="/library" search={{ media: mediaKinds }} />}>{t("home.seeAll")}</MoreLink>
      }
    >
      <StoryCards
        items={chosen.map((work) => ({
          id: work.id,
          title: work.title,
          meta: workLine(work, t),
          excerpt: work === lead ? (detail?.excerpt ?? work.synopsis) : undefined,
          language: work.language,
          counts: countsOf(work.media, t),
          cover: coverOf(work),
          link: workLink(work),
        }))}
      />
    </Panel>
  );
}

const kindsOfMedia = ({ media }: WorkSummary) => Object.values(media).filter((count) => count > 0).length;
