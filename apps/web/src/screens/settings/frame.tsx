import { NavGroup, PageHeader, SettingsLayout } from "@app/ui";
import { Link } from "@tanstack/react-router";
import {
  Accessibility,
  Bell,
  BookOpen,
  Clapperboard,
  Keyboard,
  Palette,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMedia } from "../../library/use-media.ts";
import styles from "../screens.module.css";
import { type SettingsPage, settingsGroups } from "./pages.ts";

const PHONE = "(width < 45rem)";

const icons: Record<SettingsPage, ReactNode> = {
  account: <UserRound size="1.25rem" aria-hidden />,
  appearance: <Palette size="1.25rem" aria-hidden />,
  reading: <BookOpen size="1.25rem" aria-hidden />,
  media: <Clapperboard size="1.25rem" aria-hidden />,
  notices: <Bell size="1.25rem" aria-hidden />,
  accessibility: <Accessibility size="1.25rem" aria-hidden />,
  shortcuts: <Keyboard size="1.25rem" aria-hidden />,
  privacy: <ShieldCheck size="1.25rem" aria-hidden />,
};

/** The groups of settings beside the open one. On a phone each group is a page with its own way back. */
export function SettingsFrame({
  page,
  actions,
  children,
}: {
  page: SettingsPage;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const isPhone = useMedia(PHONE);
  return (
    <div className={styles.page}>
      {isPhone ? (
        <PageHeader
          title={t(`options.${page}.title`)}
          back={{ label: t("options.back"), link: <Link to="/settings" /> }}
          actions={actions}
        />
      ) : (
        <PageHeader title={t("options.title")} text={t("options.text")} actions={actions} />
      )}
      <SettingsLayout
        label={t("options.groups")}
        links={settingsGroups.flat().map((id) => ({
          id,
          label: t(`options.${id}.title`),
          icon: icons[id],
          link: <Link to="/settings/$page" params={{ page: id }} />,
          active: id === page,
        }))}
      >
        {children}
      </SettingsLayout>
    </div>
  );
}

/** What a phone shows before choosing a group. Wide screens go straight to the first one. */
export function SettingsMenu({ first }: { first: ReactNode }) {
  const { t } = useTranslation();
  const isPhone = useMedia(PHONE);
  if (!isPhone) return first;
  return (
    <div className={styles.more}>
      <PageHeader
        title={t("options.title")}
        text={t("options.text")}
        back={{ label: t("nav.back"), link: <Link to="/more" /> }}
      />
      {settingsGroups.map((group) => (
        <NavGroup
          key={group.join()}
          items={group.map((id) => ({
            id,
            label: t(`options.${id}.title`),
            icon: icons[id],
            link: <Link to="/settings/$page" params={{ page: id }} />,
          }))}
        />
      ))}
    </div>
  );
}
