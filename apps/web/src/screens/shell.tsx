import {
  AppShell,
  Banner,
  Button,
  ButtonLink,
  type MenuItem,
  SearchButton,
  SearchDialog,
  type Section,
  Toast,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  ChartNoAxesColumn,
  Download,
  Ellipsis,
  House,
  LibraryBig,
  LogOut,
  PenLine,
  Plus,
  Search,
  Settings,
  ShieldUser,
  Sparkles,
  UserRound,
  WifiOff,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { signOut, useAccount } from "../account/session.ts";
import { useAttempt } from "../account/use-attempt.ts";
import { queries } from "../api.ts";
import { APP_NAME } from "../app-config.ts";
import { useColorMode } from "../color-mode.ts";
import { worksOfList } from "../connectors/catalogue.ts";
import { WorkActions } from "../library/work-actions.tsx";
import { useIsAway, useNewVersion } from "../offline/use-offline.ts";
import { SearchBox } from "./search.tsx";

/** Lists in the side menu. The rest are in their page. */
const SIDE_LISTS = 8;

export function Shell() {
  const { t } = useTranslation();
  const { mode, toggle } = useColorMode();
  const account = useAccount();
  const { attempt, problem, forget } = useAttempt();
  const isAway = useIsAway();
  const hasNewVersion = useNewVersion();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const [isSearching, setSearching] = useState(false);
  const { data: works } = useQuery(queries.works);
  const { data: lists } = useQuery(queries.lists);

  // biome-ignore lint/correctness/useExhaustiveDependencies: another page has been opened.
  useEffect(() => setSearching(false), [path]);
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== "k" ||
        !(event.ctrlKey || event.metaKey) ||
        event.altKey ||
        event.shiftKey
      )
        return;
      event.preventDefault();
      if (!document.querySelector("dialog:modal")) setSearching(true);
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);

  const isIn = (...places: string[]) => places.some((place) => path.startsWith(place));
  const sideLists = (lists ?? []).slice(0, SIDE_LISTS);
  const hasActiveList = sideLists.some(({ id }) => path === `/lists/${id}`);
  const inLibrary = isIn("/library", "/works/", "/series/", "/lists", "/downloads");
  const sections = {
    home: {
      id: "home",
      label: t("nav.home"),
      icon: <House size="1.25rem" aria-hidden />,
      link: <Link to="/" />,
      active: path === "/",
    },
    library: {
      id: "library",
      label: t("nav.library"),
      icon: <LibraryBig size="1.25rem" aria-hidden />,
      link: <Link to="/library" />,
      active: inLibrary,
    },
    updates: {
      id: "updates",
      label: t("nav.updates"),
      icon: <Sparkles size="1.25rem" aria-hidden />,
      link: <Link to="/updates" />,
      active: path === "/updates",
    },
    search: {
      id: "search",
      label: t("nav.search"),
      icon: <Search size="1.25rem" aria-hidden />,
      link: <Link to="/search" />,
      active: path === "/search",
    },
    activity: {
      id: "activity",
      label: t("nav.activity"),
      icon: <ChartNoAxesColumn size="1.25rem" aria-hidden />,
      link: <Link to="/activity" />,
      active: isIn("/activity"),
    },
    create: {
      id: "create",
      label: t("nav.create"),
      icon: <PenLine size="1.25rem" aria-hidden />,
      link: <Link to="/create" />,
      active: isIn("/create"),
    },
    more: {
      id: "more",
      label: t("nav.more"),
      icon: <Ellipsis size="1.25rem" aria-hidden />,
      link: <Link to="/more" />,
      active: isIn("/more", "/updates", "/downloads", "/create", "/trash", "/settings", "/admin"),
    },
  } satisfies Record<string, Section>;
  const accountItems: MenuItem[] = [
    {
      id: "account",
      label: t("account.you"),
      icon: <UserRound size="1.125rem" aria-hidden />,
      link: <Link to="/settings/$page" params={{ page: "account" }} />,
    },
    {
      id: "settings",
      label: t("options.title"),
      icon: <Settings size="1.125rem" aria-hidden />,
      link: <Link to="/settings" />,
    },
    {
      id: "downloads",
      label: t("downloads.title"),
      icon: <Download size="1.125rem" aria-hidden />,
      link: <Link to="/downloads" />,
    },
    ...(account.canAdminister
      ? [
          {
            id: "admin",
            label: t("admin.title"),
            icon: <ShieldUser size="1.125rem" aria-hidden />,
            link: <Link to="/admin" />,
          },
        ]
      : []),
    "separator",
    {
      id: "signOut",
      label: t("account.signOut"),
      icon: <LogOut size="1.125rem" aria-hidden />,
      onSelect: () => void attempt(signOut),
    },
  ];

  return (
    <WorkActions>
      <AppShell
        appName={APP_NAME}
        logo={<img src="/favicon.svg" alt="" />}
        navLabel={t("nav.label")}
        sections={[
          sections.home,
          { ...sections.library, active: inLibrary && !hasActiveList },
          sections.updates,
          sections.activity,
          ...(account.canEdit ? [sections.create] : []),
        ]}
        account={{
          label: t("account.menu"),
          name: account.name,
          link: <Link to="/settings/$page" params={{ page: "account" }} />,
          items: accountItems,
          active: isIn("/settings", "/admin"),
        }}
        compactSections={[
          sections.home,
          { ...sections.library, active: inLibrary && !isIn("/downloads") },
          sections.search,
          sections.activity,
          sections.more,
        ]}
        lists={{
          title: t("nav.lists"),
          link: <Link to="/lists" />,
          items: sideLists.map((list) => ({
            id: list.id,
            name: list.name,
            count: worksOfList(list, works ?? []).length,
            link: <Link to="/lists/$listId" params={{ listId: list.id }} />,
            active: path === `/lists/${list.id}`,
          })),
        }}
        banner={
          isAway && <Banner icon={<WifiOff size="1.25rem" aria-hidden />}>{t("offline.banner")}</Banner>
        }
        toolbar={
          <>
            {path === "/search" ? (
              <span />
            ) : (
              <SearchButton
                label={t("search.placeholder")}
                shortcut={t("search.shortcut")}
                keys="Control+K"
                onClick={() => setSearching(true)}
              />
            )}
            {account.canEdit && !isIn("/create") && (
              <ButtonLink variant="outline" link={<Link to="/create" />}>
                <Plus size="1.125rem" aria-hidden />
                {t("nav.addWork")}
              </ButtonLink>
            )}
          </>
        }
        showTop={path === "/"}
        mode={mode}
        modeLabel={mode === "dark" ? t("nav.toLight") : t("nav.toDark")}
        onToggleMode={toggle}
      >
        <Outlet />
      </AppShell>
      {hasNewVersion && !problem && (
        <Toast
          action={
            <Button variant="ghost" onClick={() => window.location.reload()}>
              {t("offline.reload")}
            </Button>
          }
        >
          {t("offline.newVersion")}
        </Toast>
      )}
      {problem && (
        <Toast
          action={
            <Button variant="ghost" onClick={forget}>
              {t("reader.dismiss")}
            </Button>
          }
        >
          {problem}
        </Toast>
      )}
      {isSearching && (
        <SearchDialog label={t("search.title")} onClose={() => setSearching(false)}>
          <SearchBox variant="dialog" onDone={() => setSearching(false)} />
        </SearchDialog>
      )}
    </WorkActions>
  );
}
