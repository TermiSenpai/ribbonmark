import { PageHeader, TabLinks } from "@app/ui";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import styles from "./screens.module.css";

/** What the pages about what has been read have in common. */
export function ActivityFrame({
  tab,
  actions,
  children,
}: {
  tab: "summary" | "history" | "notes";
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const links = {
    summary: <Link to="/activity" activeOptions={{ exact: true }} />,
    history: <Link to="/activity/history" />,
    notes: <Link to="/activity/notes" />,
  };
  return (
    <div className={styles.page}>
      <PageHeader title={t("activity.title")} text={t("activity.private")} actions={actions} />
      <TabLinks
        label={t("activity.sections")}
        links={(["summary", "history", "notes"] as const).map((id) => ({
          id,
          label: t(`activity.${id}`),
          link: links[id],
          active: id === tab,
        }))}
      />
      {children}
    </div>
  );
}
