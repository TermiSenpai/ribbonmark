import { useQuery } from "@tanstack/react-query";
import {
  type AsyncRouteComponent,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { placeFor } from "./account/entrance.ts";
import { SignInAgain } from "./account/sign-in-again.tsx";
import { queries, queryClient, useLibraryRefresh } from "./api.ts";
import { useLook } from "./color-mode.ts";
import { chapterToContinue, readSearch } from "./connectors/catalogue.ts";
import { type StepId, stepIds } from "./importing/steps.ts";
import { type CatalogPlace, catalogPlace } from "./library/catalog-place.ts";
import { savedStart, startOf } from "./look.ts";
import { type ReadTarget, readTarget } from "./reading/target.ts";
import { adminPages } from "./screens/admin/pages.ts";
import { Problem, problemCode } from "./screens/problem.tsx";
import { settingsPages } from "./screens/settings/pages.ts";

// Each screen is asked for when somebody goes to it, so that reading does not wait for the rest of the app.
const Invitation = lazyRouteComponent(() => import("./account/invitation.tsx"), "InvitationScreen");
const Login = lazyRouteComponent(() => import("./account/login.tsx"), "LoginScreen");
const Activity = lazyRouteComponent(() => import("./screens/activity.tsx"), "ActivityScreen");
const Create = lazyRouteComponent(() => import("./screens/create.tsx"), "CreateScreen");
const CreateFolder = lazyRouteComponent(() => import("./screens/create-folder.tsx"), "CreateFolderScreen");
const Downloads = lazyRouteComponent(() => import("./screens/downloads.tsx"), "DownloadsScreen");
const History = lazyRouteComponent(() => import("./screens/history.tsx"), "HistoryScreen");
const Home = lazyRouteComponent(() => import("./screens/home.tsx"), "HomeScreen");
const Library = lazyRouteComponent(() => import("./screens/library.tsx"), "LibraryScreen");
const List = lazyRouteComponent(() => import("./screens/list.tsx"), "ListScreen");
const Lists = lazyRouteComponent(() => import("./screens/lists.tsx"), "ListsScreen");
const More = lazyRouteComponent(() => import("./screens/more.tsx"), "MoreScreen");
const Notes = lazyRouteComponent(() => import("./screens/notes.tsx"), "NotesScreen");
const Reader = lazyRouteComponent(() => import("./screens/reader.tsx"), "ReaderScreen");
const Search = lazyRouteComponent(() => import("./screens/search.tsx"), "SearchScreen");
const Series = lazyRouteComponent(() => import("./screens/series.tsx"), "SeriesScreen");
const Shell = lazyRouteComponent(() => import("./screens/shell.tsx"), "Shell");
const Trash = lazyRouteComponent(() => import("./screens/trash.tsx"), "TrashScreen");
const Updates = lazyRouteComponent(() => import("./screens/updates.tsx"), "UpdatesScreen");
const Work = lazyRouteComponent(() => import("./screens/work.tsx"), "WorkScreen");
const WorkAlbum = lazyRouteComponent(() => import("./screens/work-album.tsx"), "WorkAlbum");
const WorkContents = lazyRouteComponent(() => import("./screens/work-contents.tsx"), "WorkContents");
const WorkData = lazyRouteComponent(() => import("./screens/work-data.tsx"), "WorkData");
const WorkNotes = lazyRouteComponent(() => import("./screens/work-notes.tsx"), "WorkNotes");

/** What a route shows when it takes something from the address. Its screen also comes before the page changes. */
const opening = (screen: AsyncRouteComponent<never>, Shown: () => ReactNode) =>
  Object.assign(Shown, { preload: () => screen.preload?.() });

let isOpening = true;

const root = createRootRoute({
  beforeLoad: async ({ location }) => {
    const session = await queryClient.ensureQueryData(queries.session);
    const place = placeFor(session, location.pathname, location.href);
    if (place) throw redirect({ ...place, replace: true });
    // The app can open somewhere else than at home. Going back home later is going home.
    if (!isOpening || session.state !== "signedIn") return;
    isOpening = false;
    const [entry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    const start = startOf(savedStart(), location.pathname, entry?.type ?? "navigate");
    if (start) throw redirect({ to: start, replace: true });
  },
  component: function Root() {
    const { data: session } = useQuery(queries.session);
    const isSignedIn = session?.state === "signedIn";
    useLook(isSignedIn);
    return (
      <>
        <Outlet />
        {isSignedIn && <WhileSignedIn />}
      </>
    );
  },
  notFoundComponent: () => <Problem code="notFound" />,
  errorComponent: ({ error }) => (
    <Problem code={problemCode(error)} onRetry={() => window.location.reload()} />
  ),
});

function WhileSignedIn() {
  useLibraryRefresh();
  return <SignInAgain />;
}

const login = createRoute({
  getParentRoute: () => root,
  path: "/login",
  /** A place of the app, never of another site. */
  validateSearch: ({ to }: Record<string, unknown>): { to?: string } =>
    typeof to === "string" && /^\/(?![/\\])/.test(to) ? { to } : {},
  component: opening(Login, function LoginRoute() {
    return <Login to={login.useSearch().to} />;
  }),
});
const invitation = createRoute({
  getParentRoute: () => root,
  path: "/invitation/$token",
  component: opening(Invitation, function InvitationRoute() {
    return <Invitation token={invitation.useParams().token} />;
  }),
});
const Setup = lazyRouteComponent(() => import("./account/setup.tsx"), "SetupScreen");
const setup = createRoute({
  getParentRoute: () => root,
  path: "/setup",
  validateSearch: ({ step }: Record<string, unknown>): { step?: string } =>
    typeof step === "string" ? { step } : {},
  component: opening(Setup, function SetupRoute() {
    return <Setup step={setup.useSearch().step} />;
  }),
});

const shell = createRoute({ getParentRoute: () => root, id: "shell", component: Shell });
const home = createRoute({ getParentRoute: () => shell, path: "/", component: Home });
/** The chapter that was being read. */
const goOn = createRoute({
  getParentRoute: () => root,
  path: "/continue",
  beforeLoad: async () => {
    const works = await queryClient.ensureQueryData(queries.works).catch(() => []);
    const chapterId = chapterToContinue(works);
    if (!chapterId) throw redirect({ to: "/", replace: true });
    throw redirect({ to: "/read/$chapterId", params: { chapterId }, replace: true });
  },
});
const library = createRoute({
  getParentRoute: () => shell,
  path: "/library",
  validateSearch: readSearch,
  component: opening(Library, function LibraryRoute() {
    return <Library search={library.useSearch()} />;
  }),
});
const updates = createRoute({ getParentRoute: () => shell, path: "/updates", component: Updates });
const search = createRoute({
  getParentRoute: () => shell,
  path: "/search",
  validateSearch: ({ q }: Record<string, unknown>): { q?: string } =>
    typeof q === "string" || typeof q === "number" ? { q: String(q) } : {},
  component: opening(Search, function SearchRoute() {
    return <Search query={search.useSearch().q ?? ""} />;
  }),
});
const lists = createRoute({ getParentRoute: () => shell, path: "/lists", component: Lists });
const list = createRoute({
  getParentRoute: () => shell,
  path: "/lists/$listId",
  component: opening(List, function ListRoute() {
    const { listId } = list.useParams();
    return <List key={listId} listId={listId} />;
  }),
});
const series = createRoute({
  getParentRoute: () => shell,
  path: "/series/$name",
  component: opening(Series, function SeriesRoute() {
    return <Series name={series.useParams().name} />;
  }),
});
const more = createRoute({ getParentRoute: () => shell, path: "/more", component: More });
const downloads = createRoute({
  getParentRoute: () => shell,
  path: "/downloads",
  component: Downloads,
});
const activity = createRoute({ getParentRoute: () => shell, path: "/activity", component: Activity });
const history = createRoute({
  getParentRoute: () => shell,
  path: "/activity/history",
  component: History,
});
const notes = createRoute({ getParentRoute: () => shell, path: "/activity/notes", component: Notes });

const Settings = lazyRouteComponent(() => import("./screens/settings/index.tsx"), "SettingsScreen");
const settings = createRoute({
  getParentRoute: () => shell,
  path: "/settings",
  component: Settings,
});
const settingsPage = createRoute({
  getParentRoute: () => shell,
  path: "/settings/$page",
  component: opening(Settings, function SettingsPageRoute() {
    const { page } = settingsPage.useParams();
    return <Settings page={settingsPages.find((id) => id === page)} />;
  }),
});

const Admin = lazyRouteComponent(() => import("./screens/admin/index.tsx"), "AdminScreen");
const admin = createRoute({ getParentRoute: () => shell, path: "/admin", component: Admin });
const adminPage = createRoute({
  getParentRoute: () => shell,
  path: "/admin/$page",
  /** The one of a list that is open. */
  validateSearch: ({ open }: Record<string, unknown>): { open?: string } =>
    typeof open === "string" && open !== "" ? { open } : {},
  component: opening(Admin, function AdminPageRoute() {
    const { page } = adminPage.useParams();
    return <Admin page={adminPages.find((id) => id === page)} open={adminPage.useSearch().open} />;
  }),
});

const create = createRoute({ getParentRoute: () => shell, path: "/create", component: Create });
const createFolder = createRoute({
  getParentRoute: () => shell,
  path: "/create/folder",
  validateSearch: ({ path }: Record<string, unknown>): { path?: string } =>
    typeof path === "string" && path !== "" ? { path } : {},
  component: opening(CreateFolder, function CreateFolderRoute() {
    return <CreateFolder path={createFolder.useSearch().path} />;
  }),
});
// What is only for those who write is not sent to those who read.
const Import = lazyRouteComponent(() => import("./screens/import.tsx"), "ImportScreen");
const importNew = createRoute({
  getParentRoute: () => shell,
  path: "/create/import",
  component: Import,
});
const importOpen = createRoute({
  getParentRoute: () => shell,
  path: "/create/import/$importId",
  validateSearch: ({ step }: Record<string, unknown>): { step?: StepId } => {
    const known = stepIds.find((id) => id === step);
    return known ? { step: known } : {};
  },
  component: opening(Import, function ImportOpenRoute() {
    const { importId } = importOpen.useParams();
    return <Import key={importId} importId={importId} step={importOpen.useSearch().step} />;
  }),
});
const Catalogs = lazyRouteComponent(() => import("./screens/catalogs.tsx"), "CatalogsScreen");
const Catalog = lazyRouteComponent(() => import("./screens/catalog.tsx"), "CatalogScreen");
const catalogs = createRoute({
  getParentRoute: () => shell,
  path: "/create/catalogs",
  component: Catalogs,
});
const catalog = createRoute({
  getParentRoute: () => shell,
  path: "/create/catalogs/$catalogId",
  validateSearch: (search: Record<string, unknown>): CatalogPlace => catalogPlace(search),
  component: opening(Catalog, function CatalogRoute() {
    const place = catalog.useSearch();
    const { catalogId } = catalog.useParams();
    return <Catalog key={`${catalogId} ${place.path ?? ""}`} catalogId={catalogId} place={place} />;
  }),
});
const WorkForm = lazyRouteComponent(() => import("./screens/create-work.tsx"), "CreateWorkScreen");
const Write = lazyRouteComponent(() => import("./screens/write.tsx"), "WriteScreen");
const KeepWriting = lazyRouteComponent(() => import("./screens/write.tsx"), "KeepWriting");
const createWork = createRoute({
  getParentRoute: () => shell,
  path: "/create/$workId",
  component: opening(WorkForm, function CreateWorkRoute() {
    const { workId } = createWork.useParams();
    return <WorkForm key={workId} workId={workId} />;
  }),
});
const trash = createRoute({ getParentRoute: () => shell, path: "/trash", component: Trash });

const work = createRoute({
  getParentRoute: () => shell,
  path: "/works/$workId",
  component: opening(Work, function WorkRoute() {
    const { workId } = work.useParams();
    return <Work key={workId} workId={workId} />;
  }),
});
const workTabs = [
  createRoute({ getParentRoute: () => work, path: "/", component: WorkContents }),
  createRoute({ getParentRoute: () => work, path: "/album", component: WorkAlbum }),
  createRoute({ getParentRoute: () => work, path: "/notes", component: WorkNotes }),
  createRoute({ getParentRoute: () => work, path: "/data", component: WorkData }),
] as const;

const reader = createRoute({
  getParentRoute: () => root,
  path: "/read/$chapterId",
  /** Note or passage to open the chapter at. */
  validateSearch: (search: Record<string, unknown>): ReadTarget => readTarget(search),
  component: opening(Reader, function ReadRoute() {
    const { chapterId } = reader.useParams();
    // A new chapter starts from scratch: nothing of the previous position may leak into it.
    return <Reader key={chapterId} chapterId={chapterId} target={reader.useSearch()} />;
  }),
});

const keepWriting = createRoute({
  getParentRoute: () => root,
  path: "/write/$workId",
  component: opening(KeepWriting, function KeepWritingRoute() {
    return <KeepWriting workId={keepWriting.useParams().workId} />;
  }),
});
const write = createRoute({
  getParentRoute: () => root,
  path: "/write/$workId/$chapterId",
  validateSearch: ({ view }: Record<string, unknown>): { view?: "preview" } =>
    view === "preview" ? { view } : {},
  component: opening(Write, function WriteRoute() {
    return <Write {...write.useParams()} view={write.useSearch().view} />;
  }),
});

export const router = createRouter({
  routeTree: root.addChildren([
    shell.addChildren([
      home,
      library,
      updates,
      search,
      lists,
      list,
      series,
      more,
      downloads,
      activity,
      history,
      notes,
      create,
      createFolder,
      importNew,
      importOpen,
      catalogs,
      catalog,
      createWork,
      trash,
      settings,
      settingsPage,
      admin,
      adminPage,
      work.addChildren([...workTabs]),
    ]),
    login,
    invitation,
    setup,
    goOn,
    reader,
    keepWriting,
    write,
  ]),
  // The reader and the editor take care of their own position.
  scrollRestoration: ({ location }) => !/^\/(?:read|write)\//.test(location.pathname),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
