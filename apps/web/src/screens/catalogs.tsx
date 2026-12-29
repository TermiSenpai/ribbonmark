import { ButtonLink, EmptyState, ListRows, PageHeader } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Blocks, Globe } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAccount } from "../account/session.ts";
import { queries } from "../api.ts";
import { Problem, problemCode } from "./problem.tsx";
import styles from "./screens.module.css";

/** The other places where works can be looked for. */
export function CatalogsScreen() {
  const { t } = useTranslation();
  const { canAdminister } = useAccount();
  const { data: catalogs, error, refetch } = useQuery(queries.catalogs);
  if (error && !catalogs) return <Problem code={problemCode(error)} onRetry={() => void refetch()} />;
  if (!catalogs) return null;
  const manage = <Link to="/admin/$page" params={{ page: "extensions" }} />;
  return (
    <div className={styles.page}>
      <PageHeader
        title={t("catalogs.title")}
        text={t("catalogs.text")}
        back={{ label: t("nav.back"), link: <Link to="/create" /> }}
        actions={
          canAdminister &&
          catalogs.length > 0 && (
            <ButtonLink variant="ghost" iconOnPhone link={manage}>
              <Blocks size="1.125rem" aria-hidden />
              <span>{t("catalogs.manage")}</span>
            </ButtonLink>
          )
        }
      />
      {catalogs.length === 0 ? (
        <EmptyState
          icon={<Globe size="2rem" aria-hidden />}
          title={t("catalogs.empty")}
          text={t(canAdminister ? "catalogs.emptyText" : "catalogs.emptyReader")}
          action={
            canAdminister && (
              <ButtonLink variant="primary" link={manage}>
                {t("catalogs.manage")}
              </ButtonLink>
            )
          }
        />
      ) : (
        <ListRows
          rows={catalogs.map(({ id, name, description }) => ({
            id,
            icon: <Globe size="1.25rem" aria-hidden />,
            title: name,
            detail: description,
            link: <Link to="/create/catalogs/$catalogId" params={{ catalogId: id }} />,
          }))}
        />
      )}
    </div>
  );
}
