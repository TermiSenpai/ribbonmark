import { createRootRoute, createRoute, createRouter, Outlet } from "@tanstack/react-router";
import { useLibraryRefresh } from "./api.ts";
import { HomeScreen } from "./screens/home.tsx";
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
const reader = createRoute({
  getParentRoute: () => root,
  path: "/read/$chapterId",
  component: function Read() {
    const { chapterId } = reader.useParams();
    // A new chapter starts from scratch: nothing of the previous position may leak into it.
    return <ReaderScreen key={chapterId} chapterId={chapterId} />;
  },
});

export const router = createRouter({
  routeTree: root.addChildren([shell.addChildren([home, work]), reader]),
  scrollRestoration: false,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
