import { createRootRoute, createRoute, createRouter, Outlet } from "@tanstack/react-router";
import { useLibraryRefresh } from "./api.ts";
import { HomeScreen } from "./screens/home.tsx";
import { NotesScreen } from "./screens/notes.tsx";
import { Problem } from "./screens/problem.tsx";
import { ReaderScreen } from "./screens/reader.tsx";
import { Shell } from "./screens/shell.tsx";
import { WorkScreen } from "./screens/work.tsx";

const root = createRootRoute({
  component: function Root() {
    useLibraryRefresh();
    return <Outlet />;
  },
  notFoundComponent: () => <Problem code="notFound" />,
  errorComponent: () => <Problem code="server.unexpected" />,
});

const shell = createRoute({ getParentRoute: () => root, id: "shell", component: Shell });
const home = createRoute({ getParentRoute: () => shell, path: "/", component: HomeScreen });
const work = createRoute({
  getParentRoute: () => shell,
  path: "/works/$workId",
  component: function Work() {
    return <WorkScreen workId={work.useParams().workId} />;
  },
});
const workNotes = createRoute({
  getParentRoute: () => shell,
  path: "/works/$workId/notes",
  component: function WorkNotes() {
    return <WorkScreen workId={workNotes.useParams().workId} tab="notes" />;
  },
});
const notes = createRoute({ getParentRoute: () => shell, path: "/activity/notes", component: NotesScreen });
const reader = createRoute({
  getParentRoute: () => root,
  path: "/read/$chapterId",
  /** Note to open the chapter at. */
  validateSearch: ({ note }: Record<string, unknown>): { note?: string } =>
    typeof note === "string" ? { note } : {},
  component: function Read() {
    const { chapterId } = reader.useParams();
    // A new chapter starts from scratch: nothing of the previous position may leak into it.
    return <ReaderScreen key={chapterId} chapterId={chapterId} noteId={reader.useSearch().note} />;
  },
});

export const router = createRouter({
  routeTree: root.addChildren([shell.addChildren([home, work, workNotes, notes]), reader]),
  scrollRestoration: false,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
