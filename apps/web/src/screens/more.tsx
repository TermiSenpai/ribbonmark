import { NavGroup, type NavGroupItem, Notice, PageHeader } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Download,
  ListVideo,
  LogOut,
  Moon,
  PenLine,
  Settings,
  ShieldUser,
  Sparkles,
  Sun,
  Trash2,
  UserRound,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { signOut, useAccount } from "../account/session.ts";
import { useAttempt } from "../account/use-attempt.ts";
import { queries } from "../api.ts";
import { useColorMode } from "../color-mode.ts";
import { shareOfSpace } from "../connectors/downloads.ts";
import { sizeText } from "../connectors/files.ts";
import { useDownloads } from "../offline/use-offline.ts";
import styles from "./screens.module.css";

/** What does not fit in the bar of a phone. */
export function MoreScreen() {
  const { t, i18n } = useTranslation();
  const { used } = shareOfSpace(useDownloads(), null);
  const { mode, toggle } = useColorMode();
  const { data: lists } = useQuery(queries.lists);
  const account = useAccount();
  const { attempt, problem } = useAttempt();
  const writing: NavGroupItem[] = [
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
  ];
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
            id: "downloads",
            label: t("downloads.title"),
            icon: <Download aria-hidden />,
            aside: used > 0 ? sizeText(used, i18n.language) : undefined,
            link: <Link to="/downloads" />,
          },
          ...(account.canEdit ? writing : []),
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
      <NavGroup
        items={[
          {
            id: "account",
            label: account.name,
            icon: <UserRound aria-hidden />,
            link: <Link to="/settings/$page" params={{ page: "account" }} />,
          },
          ...(account.canAdminister
            ? [
                {
                  id: "admin",
                  label: t("admin.title"),
                  icon: <ShieldUser aria-hidden />,
                  link: <Link to="/admin" />,
                },
              ]
            : []),
          {
            id: "signOut",
            label: t("account.signOut"),
            icon: <LogOut aria-hidden />,
            onSelect: () => void attempt(signOut),
          },
        ]}
      />
      <div role="alert">{problem && <Notice tone="warning">{problem}</Notice>}</div>
    </div>
  );
}
