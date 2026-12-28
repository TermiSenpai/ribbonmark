import { AppShell } from "@app/ui";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { ChartNoAxesColumn, House } from "lucide-react";
import { useTranslation } from "react-i18next";
import { APP_NAME } from "../app-config.ts";
import { useColorMode } from "../color-mode.ts";

export function Shell() {
  const { t } = useTranslation();
  const { mode, toggle } = useColorMode();
  const path = useRouterState({ select: (state) => state.location.pathname });
  return (
    <AppShell
      appName={APP_NAME}
      logo={<img src="/favicon.svg" alt="" />}
      navLabel={t("nav.label")}
      sections={[
        {
          id: "home",
          label: t("nav.home"),
          icon: <House size={20} aria-hidden />,
          link: <Link to="/" />,
          active: path === "/",
        },
        {
          id: "activity",
          label: t("nav.activity"),
          icon: <ChartNoAxesColumn size={20} aria-hidden />,
          link: <Link to="/activity/notes" />,
          active: path.startsWith("/activity"),
        },
      ]}
      mode={mode}
      modeLabel={mode === "dark" ? t("nav.toLight") : t("nav.toDark")}
      onToggleMode={toggle}
    >
      <Outlet />
    </AppShell>
  );
}
