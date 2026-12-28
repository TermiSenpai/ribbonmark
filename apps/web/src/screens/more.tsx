import { NavGroup, PageHeader } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ListVideo, Moon, PenLine, Settings, Sparkles, Sun, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { queries } from "../api.ts";
import { useColorMode } from "../color-mode.ts";
import styles from "./screens.module.css";

/** What does not fit in the bar of a phone. */
export function MoreScreen() {
  const { t } = useTranslation();
  const { mode, toggle } = useColorMode();
  const { data: lists } = useQuery(queries.lists);
  return (
    <div className={styles.more}>
      <PageHeader title={t("nav.more")} />
      <NavGroup
        items={[
          {
            id: "updates",
            label: t("nav.updates"),
            icon: <Sparkles aria-hidden />,
            link: <Link to="/updates" />,
          },
          {
            id: "lists",
            label: t("lists.title"),
            icon: <ListVideo aria-hidden />,
            aside: lists && lists.length > 0 ? String(lists.length) : undefined,
            link: <Link to="/lists" />,
          },
          {
            id: "create",
            label: t("nav.create"),
            icon: <PenLine aria-hidden />,
            link: <Link to="/create" />,
          },
          {
            id: "trash",
            label: t("nav.trash"),
            icon: <Trash2 aria-hidden />,
            link: <Link to="/trash" />,
          },
        ]}
      />
      <NavGroup
        items={[
          {
            id: "settings",
            label: t("options.title"),
            icon: <Settings aria-hidden />,
            link: <Link to="/settings" />,
          },
          {
            id: "mode",
            label: mode === "dark" ? t("nav.toLight") : t("nav.toDark"),
            icon: mode === "dark" ? <Sun aria-hidden /> : <Moon aria-hidden />,
            onSelect: toggle,
          },
        ]}
      />
    </div>
  );
}
