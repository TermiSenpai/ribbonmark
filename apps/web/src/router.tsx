import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import { queries, queryClient, useLibraryRefresh } from "./api.ts";
import { useLook } from "./color-mode.ts";
import { chapterToContinue, readSearch } from "./connectors/catalogue.ts";
import { type StepId, stepIds } from "./importing/steps.ts";
import { savedStart, startOf } from "./look.ts";
import { type ReadTarget, readTarget } from "./reading/target.ts";
import { ActivityScreen } from "./screens/activity.tsx";
import { CreateScreen } from "./screens/create.tsx";
import { CreateFolderScreen } from "./screens/create-folder.tsx";
import { HistoryScreen } from "./screens/history.tsx";
import { HomeScreen } from "./screens/home.tsx";
import { LibraryScreen } from "./screens/library.tsx";
import { ListScreen } from "./screens/list.tsx";
import { ListsScreen } from "./screens/lists.tsx";
import { MoreScreen } from "./screens/more.tsx";
import { NotesScreen } from "./screens/notes.tsx";
import { Problem } from "./screens/problem.tsx";
import { ReaderScreen } from "./screens/reader.tsx";
import { SearchScreen } from "./screens/search.tsx";
import { SeriesScreen } from "./screens/series.tsx";
import { settingsPages } from "./screens/settings/pages.ts";
import { Shell } from "./screens/shell.tsx";
import { TrashScreen } from "./screens/trash.tsx";
import { UpdatesScreen } from "./screens/updates.tsx";
import { WorkScreen } from "./screens/work.tsx";
import { WorkAlbum } from "./screens/work-album.tsx";
import { WorkContents } from "./screens/work-contents.tsx";
import { WorkData } from "./screens/work-data.tsx";
import { WorkNotes } from "./screens/work-notes.tsx";

let isOpening = true;

const root = createRootRoute({
  /** The app can open somewhere else than at home. Going back home later is going home. */
  beforeLoad: ({ location }) => {
    if (!isOpening) return;
    isOpening = false;
    const [entry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    const start = startOf(savedStart(), location.pathname, entry?.type ?? "navigate");
    if (start) throw redirect({ to: start, replace: true });
  },
  component: function Root() {
    useLibraryRefresh();
    useLook();
    return <Outlet />;
  },
  notFoundComponent: () => <Problem code="notFound" />,
  errorComponent: () => <Problem code="server.unexpected" />,
});

const shell = createRoute({ getParentRoute: () => root, id: "shell", component: Shell });
const home = createRoute({ getParentRoute: () => shell, path: "/", component: HomeScreen });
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
  component: function Library() {
    return <LibraryScreen search={library.useSearch()} />;
  },
});
const updates = createRoute({ getParentRoute: () => shell, path: "/updates", component: UpdatesScreen });
const search = createRoute({
  getParentRoute: () => shell,
  path: "/search",
  validateSearch: ({ q }: Record<string, unknown>): { q?: string } =>
    typeof q === "string" || typeof q === "number" ? { q: String(q) } : {},
  component: function Search() {
    return <SearchScreen query={search.useSearch().q ?? ""} />;
  },
});
const lists = createRoute({ getParentRoute: () => shell, path: "/lists", component: ListsScreen });
const list = createRoute({
  getParentRoute: () => shell,
  path: "/lists/$listId",
  component: function List() {
    const { listId } = list.useParams();
    return <ListScreen key={listId} listId={listId} />;
  },
});
const series = createRoute({
  getParentRoute: () => shell,
  path: "/series/$name",
  component: function Series() {
    return <SeriesScreen name={series.useParams().name} />;
  },
});
const more = createRoute({ getParentRoute: () => shell, path: "/more", component: MoreScreen });
const activity = createRoute({ getParentRoute: () => shell, path: "/activity", component: ActivityScreen });
const history = createRoute({
  getParentRoute: () => shell,
  path: "/activity/history",
  component: HistoryScreen,
});
const notes = createRoute({ getParentRoute: () => shell, path: "/activity/notes", component: NotesScreen });

const Settings = lazyRouteComponent(() => import("./screens/settings/index.tsx"), "SettingsScreen");
const settings = createRoute({
  getParentRoute: () => shell,
  path: "/settings",
  component: () => <Settings />,
});
const settingsPage = createRoute({
  getParentRoute: () => shell,
  path: "/settings/$page",
  component: function SettingsPageRoute() {
    const { page } = settingsPage.useParams();
    return <Settings page={settingsPages.find((id) => id === page)} />;
  },
});

const create = createRoute({ getParentRoute: () => shell, path: "/create", component: CreateScreen });
const createFolder = createRoute({
  getParentRoute: () => shell,
  path: "/create/folder",
  validateSearch: ({ path }: Record<string, unknown>): { path?: string } =>
    typeof path === "string" && path !== "" ? { path } : {},
  component: function CreateFolder() {
    return <CreateFolderScreen path={createFolder.useSearch().path} />;
  },
});
// What is only for those who write is not sent to those who read.
const Import = lazyRouteComponent(() => import("./screens/import.tsx"), "ImportScreen");
const importNew = createRoute({
  getParentRoute: () => shell,
  path: "/create/import",
  component: () => <Import />,
});
const importOpen = createRoute({
  getParentRoute: () => shell,
  path: "/create/import/$importId",
  validateSearch: ({ step }: Record<string, unknown>): { step?: StepId } => {
    const known = stepIds.find((id) => id === step);
    return known ? { step: known } : {};
  },
  component: function ImportOpen() {
    const { importId } = importOpen.useParams();
    return <Import key={importId} importId={importId} step={importOpen.useSearch().step} />;
  },
});
const WorkForm = lazyRouteComponent(() => import("./screens/create-work.tsx"), "CreateWorkScreen");
const Write = lazyRouteComponent(() => import("./screens/write.tsx"), "WriteScreen");
const KeepWriting = lazyRouteComponent(() => import("./screens/write.tsx"), "KeepWriting");
const createWork = createRoute({
  getParentRoute: () => shell,
  path: "/create/$workId",
  component: function CreateWork() {
    const { workId } = createWork.useParams();
    return <WorkForm key={workId} workId={workId} />;
  },
});
const trash = createRoute({ getParentRoute: () => shell, path: "/trash", component: TrashScreen });

const work = createRoute({
  getParentRoute: () => shell,
  path: "/works/$workId",
  component: function Work() {
    const { workId } = work.useParams();
    return <WorkScreen key={workId} workId={workId} />;
  },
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
  component: function Read() {
    const { chapterId } = reader.useParams();
    // A new chapter starts from scratch: nothing of the previous position may leak into it.
    return <ReaderScreen key={chapterId} chapterId={chapterId} target={reader.useSearch()} />;
  },
});

const keepWriting = createRoute({
  getParentRoute: () => root,
  path: "/write/$workId",
  component: function KeepWritingRoute() {
    return <KeepWriting workId={keepWriting.useParams().workId} />;
  },
});
const write = createRoute({
  getParentRoute: () => root,
  path: "/write/$workId/$chapterId",
  validateSearch: ({ view }: Record<string, unknown>): { view?: "preview" } =>
    view === "preview" ? { view } : {},
  component: function WriteRoute() {
    return <Write {...write.useParams()} view={write.useSearch().view} />;
  },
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
      activity,
      history,
      notes,
      create,
      createFolder,
      importNew,
      importOpen,
      createWork,
      trash,
      settings,
      settingsPage,
      work.addChildren([...workTabs]),
    ]),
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
