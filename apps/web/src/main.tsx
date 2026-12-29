import "@app/api-contract/browser";
import "@fontsource-variable/archivo/wght.css";
import "@fontsource-variable/literata/opsz.css";
import "@fontsource-variable/literata/opsz-italic.css";
import "./dyslexia-font.css";
import "./styles.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { queries, queryClient } from "./api.ts";
import { i18n } from "./i18n.ts";
import { startLanguage } from "./language.ts";
import { listenForInstall } from "./offline/install.ts";
import { listenForNotices } from "./offline/notices.ts";
import { startWorker } from "./offline/worker.ts";
import { router } from "./router.tsx";

startWorker();
listenForInstall();
listenForNotices((path) => void router.navigate({ to: path }));
// What the first screen needs is asked for at the same time as the language, not after it.
void queryClient.prefetchQuery(queries.session);
const opened: { routeId: keyof typeof router.routesById }[] = router.matchRoutes(router.latestLocation);
for (const { routeId } of opened) void router.loadRouteChunk(router.routesById[routeId])?.catch(() => {});
await startLanguage();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>
  </StrictMode>,
);
